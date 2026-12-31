import { randomUUID } from 'node:crypto';
import { link, lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import type { CandidateTriagePlan, CandidateTriageWriter } from '../application/work/triage-candidate';
import { acceptCandidateContent } from '../application/work/triage-properties';
import { parseWorkNote, type WorkNoteSource } from '../domain/work-note';
import { parseFrontmatter, resolveVaultPath } from './filesystem-vault';

export class FilesystemAcceptanceWriter implements CandidateTriageWriter {
  constructor(
    private readonly vault: string,
    private readonly source: WorkNoteSource,
    private readonly destination: string,
    private readonly parent?: WorkNoteSource,
  ) {}

  async apply(plan: CandidateTriagePlan): Promise<string> {
    if (plan.kind !== 'accept-candidate-as-epic' && plan.kind !== 'accept-candidate-as-story') {
      throw new Error('Only Candidate acceptance is supported.');
    }
    if (plan.path !== this.source.path) throw new Error('Candidate moved before acceptance.');
    const body = acceptCandidateContent(this.source.body, plan);
    const result = parseWorkNote({ path: this.destination, body, frontmatter: parseFrontmatter(body) });
    if (!result.ok) throw new Error('Acceptance would produce an invalid note. Run focus-flow check.');
    return this.move(body);
  }

  async move(replacement?: string): Promise<string> {
    const from = resolveVaultPath(this.vault, this.source.path);
    const to = resolveVaultPath(this.vault, this.destination);
    const vault = await realpath(this.vault);
    await assertDirectPath(this.vault, vault, from);
    await mkdir(dirname(to), { recursive: true });
    await assertDirectPath(this.vault, vault, dirname(to));
    await assertAvailable(to);
    if (this.parent) await assertUnchanged(resolveVaultPath(this.vault, this.parent.path), this.parent.body);
    if (replacement !== undefined) await replaceSource(from, this.source.body, replacement);
    await assertUnchanged(from, replacement ?? this.source.body);
    // A plain rename can silently replace a destination created after preflight.
    try {
      await link(from, to);
      await unlink(from);
    } catch (error) {
      const reason = error instanceof Error && 'code' in error ? String(error.code) : 'I/O error';
      throw new Error(`Acceptance move incomplete (${reason}). Check ${this.source.path} and ${this.destination} before retrying.`);
    }
    return this.destination;
  }
}

async function assertDirectPath(vault: string, realVault: string, path: string) {
  if (relative(realVault, await realpath(path)) !== relative(vault, path)) {
    throw new Error('Cannot accept through a symbolic link.');
  }
}

async function assertAvailable(path: string) {
  try {
    await lstat(path);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
  throw new Error('Focus Flow acceptance destination already exists.');
}

async function assertUnchanged(path: string, expected: string) {
  if (await readFile(path, 'utf8') !== expected) throw new Error('Note changed before acceptance. Refresh and retry.');
}

async function replaceSource(path: string, expected: string, body: string) {
  const temporary = join(dirname(path), `.${randomUUID()}.tmp`);
  await writeFile(temporary, body, { flag: 'wx', mode: (await lstat(path)).mode });
  try {
    await assertUnchanged(path, expected);
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary);
    throw error;
  }
}
