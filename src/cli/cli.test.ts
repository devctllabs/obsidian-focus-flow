import { mkdtemp, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { FilesystemAcceptanceWriter } from './filesystem-acceptance-writer';
import { FilesystemWorkNoteRepository } from './filesystem-vault';
import { runCli, type CliIo } from './main';

const firstId = '01990000-0000-7000-8000-000000000001';
const secondId = '01990000-0000-7000-8000-000000000002';

describe('Focus Flow CLI', () => {
  it('prints the package version without requiring a Vault', async () => {
    const output: string[] = [];
    const errors: string[] = [];

    const exitCode = await runCli(['--version'], io(output, errors));

    expect(exitCode).toBe(0);
    expect(output.join('')).toBe(`${pkg.version}\n`);
    expect(errors).toEqual([]);
  });

  it('creates a Candidate and emits one JSON document', async () => {
    const vault = await createVault();
    const output: string[] = [];

    const exitCode = await runCli(
      ['create', 'candidate', '--vault', vault, '--title', 'Capture friction', '--json'],
      io(output, output),
    );

    expect(exitCode, output.join('')).toBe(0);
    expect(JSON.parse(output.join(''))).toMatchObject({
      ok: true,
      command: 'create candidate',
      entity: { id: firstId, key: 'FF-1', title: 'Capture friction' },
    });
    const candidate = await readFile(
      join(vault, 'Focus Flow/Inbox/FF-1 Capture friction.md'),
      'utf8',
    );
    expect(candidate).toContain('## Description');
    expect(candidate).toContain('  inbox_rank: a0');
    expect(candidate).not.toContain('# Capture friction');
  });

  it('creates a Task under the unique Story selected by FF key', async () => {
    const vault = await createVault();
    await writeManaged(
      vault,
      'Stories/FF-7 Ship the smallest slice.md',
      storyNote('FF-7'),
    );
    const output: string[] = [];

    const exitCode = await runCli(
      ['create', 'task', '--vault', vault, '--story', 'FF-7', '--title', 'Verify CLI'],
      io(output, output),
    );

    expect(exitCode, output.join('')).toBe(0);
    expect(output.join('')).toContain('Created Task FF-8');
    const task = await readFile(
      join(vault, 'Focus Flow/Tasks/FF-8 Verify CLI.md'),
      'utf8',
    );
    expect(task).toContain(`story_id: ${secondId}`);
    expect(task).toContain('story_link: "[[Focus Flow/Stories/FF-7 Ship the smallest slice]]"');
  });

  it('reports consistency diagnostics without treating missing MISSION.md as an error', async () => {
    const vault = await createVault();
    await writeManaged(vault, 'Inbox/FF-1 First.md', candidateNote(firstId, 'FF-1'));
    await writeManaged(vault, 'Inbox/FF-1 Duplicate.md', candidateNote(secondId, 'FF-1'));
    const output: string[] = [];

    const exitCode = await runCli(
      ['check', '--vault', vault, '--json'],
      io(output),
    );

    const result = JSON.parse(output.join('')) as {
      ok: boolean;
      diagnostics: Array<{ code: string; severity: string }>;
    };
    expect(exitCode).toBe(1);
    expect(result.ok).toBe(false);
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'duplicate-key', severity: 'error' }),
        expect.objectContaining({ code: 'missing-mission', severity: 'warning' }),
      ]),
    );
  });

  it('exits zero when check finds only a transition-timestamp warning', async () => {
    const vault = await createVault();
    await writeManaged(vault, 'MISSION.md', '# Mission\n');
    await writeManaged(vault, 'Epics/FF-6 Epic.md', epicNote());
    await writeManaged(
      vault,
      'Stories/FF-7 Ship the smallest slice.md',
      storyNote('FF-7'),
    );
    await writeManaged(vault, 'Tasks/FF-8 Verify CLI.md', taskNote());
    const output: string[] = [];

    const exitCode = await runCli(
      ['check', '--vault', vault, '--json'],
      io(output),
    );

    expect(exitCode).toBe(0);
    expect(JSON.parse(output.join(''))).toMatchObject({
      ok: true,
      diagnostics: [{
        code: 'missing-transition-timestamp',
        severity: 'warning',
      }],
    });
  });

  it('reports Tag Catalog diagnostics as warnings without failing check', async () => {
    const vault = await createVault();
    await writeManaged(vault, 'MISSION.md', '# Mission\n');
    await writeManaged(
      vault,
      'Inbox/FF-1 Tagged.md',
      candidateNote(firstId, 'FF-1', ['area/focus']),
    );
    await writeManaged(
      vault,
      'TAGS.md',
      '---\nfocus_flow: [broken\n---\n',
    );
    const output: string[] = [];

    const exitCode = await runCli(
      ['check', '--vault', vault, '--json'],
      io(output),
    );

    const result = JSON.parse(output.join('')) as {
      ok: boolean;
      diagnostics: Array<{
        code: string;
        path: string;
        severity: string;
      }>;
    };
    expect(exitCode).toBe(0);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-tag-catalog',
          path: 'Focus Flow/TAGS.md',
          severity: 'warning',
        }),
        expect.objectContaining({
          code: 'uncataloged-tag',
          path: 'Focus Flow/Inbox/FF-1 Tagged.md',
          severity: 'warning',
        }),
      ]),
    );
    expect(output.join('')).not.toContain(vault);
  });

  it('accepts an exact Cataloged Tag on current work', async () => {
    const vault = await createVault();
    await writeManaged(vault, 'MISSION.md', '# Mission\n');
    await writeManaged(
      vault,
      'Inbox/FF-1 Tagged.md',
      candidateNote(firstId, 'FF-1', ['area/focus']),
    );
    await writeManaged(
      vault,
      'TAGS.md',
      `---
focus_flow:
  schema_version: 1
  type: tag_catalog
  tags:
    area/focus: {}
---
Use the narrowest relevant tag.
`,
    );
    const output: string[] = [];

    const exitCode = await runCli(
      ['check', '--vault', vault, '--json'],
      io(output),
    );

    expect(exitCode).toBe(0);
    expect(JSON.parse(output.join(''))).toMatchObject({
      ok: true,
      command: 'check',
      diagnostics: [],
    });
  });

  it('does not expose note bodies or absolute vault paths in diagnostics', async () => {
    const vault = await createVault();
    await writeManaged(vault, 'MISSION.md', '# Mission\n');
    await writeManaged(
      vault,
      'Tasks/FF-8 Broken.md',
      `---\nfocus_flow:\n  schema_version: 1\n  type: task\n---\nPRIVATE BODY SENTINEL\n`,
    );
    const output: string[] = [];

    const exitCode = await runCli(
      ['check', '--vault', vault, '--json'],
      io(output),
    );

    expect(exitCode).toBe(1);
    expect(output.join('')).not.toContain('PRIVATE BODY SENTINEL');
    expect(output.join('')).not.toContain(vault);
  });

  it('fails check when the configured root cannot be read safely', async () => {
    const vault = await createVault();
    await writeFile(
      join(vault, '.obsidian/plugins/focus-flow/data.json'),
      JSON.stringify({ rootFolder: '../outside-vault' }),
    );
    const output: string[] = [];

    const exitCode = await runCli(
      ['check', '--vault', vault, '--json'],
      io(output),
    );

    expect(exitCode).toBe(1);
    expect(JSON.parse(output.join(''))).toMatchObject({
      ok: false,
      command: 'check',
      error: 'Focus Flow could not read managed notes.',
    });
  });

  it('returns usage exit code 2 for an unknown command', async () => {
    const output: string[] = [];
    const errors: string[] = [];

    const exitCode = await runCli(['move', 'task'], io(output, errors));

    expect(exitCode).toBe(2);
    expect(errors.join('')).toContain('Usage: focus-flow');
  });
});

describe('Candidate acceptance', () => {
  const inbox = 'Inbox/FF-1 Direction.md';
  const epic = 'Epics/FF-1 Direction.md';
  const story = 'Stories/FF-1 Direction.md';
  const original = candidateNote(firstId, 'FF-1', ['focus'])
    .replace('focus_flow:', 'custom: keep\nfocus_flow:\n  extension: keep\n  inbox_rank: a0')
    .replace('# Candidate', '## Description\n\nA direction\n\n## Entry Review\n\nWANT\n\n## Acceptance Criteria\n\n- [x] Ready\n\n## Notes\n\n[[Link]] ^block')
    .replaceAll('\n', '\r\n');
  const acceptEpic = ['accept', 'epic', '--candidate', 'FF-1'];
  const acceptStory = ['accept', 'story', '--candidate', 'FF-1', '--epic', 'FF-6'];

  async function invoke(vault: string, args: string[], expected = 0) {
    const output: string[] = [];
    const errors: string[] = [];
    const code = await runCli([...args, '--vault', vault, '--json'], io(output, errors));
    expect(code, output.join('')).toBe(expected);
    expect(errors).toEqual([]);
    expect(output).toHaveLength(1);
    return JSON.parse(output.join('')) as Record<string, unknown>;
  }

  async function fixture(content = original) {
    const vault = await createVault();
    await writeManaged(vault, inbox, content);
    await writeManaged(vault, 'Epics/FF-6 Epic.md', epicNote().replace('focus_flow:', 'tags: [parent]\nfocus_flow:'));
    return vault;
  }

  it('appends an Epic, preserves the Candidate and fills only the missing Intent', async () => {
    const vault = await fixture();
    expect(await invoke(vault, acceptEpic)).toMatchObject({
      ok: true, command: 'accept epic', previousPath: 'Focus Flow/' + inbox, alreadyAccepted: false,
      entity: { id: firstId, key: 'FF-1', title: 'Direction', type: 'epic', lifecycle: 'backlog',
        path: 'Focus Flow/' + epic, backlogRank: 'a1', tags: ['focus'], acceptanceCriteria: [{ checked: true, text: 'Ready' }] },
    });
    const path = join(vault, 'Focus Flow', epic);
    const result = await readFile(path, 'utf8');
    expect(result).toContain('custom: keep');
    expect(result).toContain('extension: keep');
    expect(result).not.toContain('inbox_rank');
    expect(result).toContain(original.slice(original.indexOf('## Description')));
    expect(result).toContain('## Intent\r\n\r\nA direction');
    expect(result.replaceAll('\r\n', '')).not.toContain('\n');
    await expect(stat(join(vault, 'Focus Flow', inbox))).rejects.toMatchObject({ code: 'ENOENT' });
    const before = await stat(path);
    expect(await invoke(vault, acceptEpic)).toMatchObject({ alreadyAccepted: true });
    expect((await stat(path)).mtimeMs).toBe(before.mtimeMs);
    await invoke(vault, ['check']);
  });

  it('fills an existing empty Intent without adding a second heading', async () => {
    const vault = await fixture(original + '\r\n## Intent\r\n');
    await invoke(vault, acceptEpic);
    const content = await readFile(join(vault, 'Focus Flow', epic), 'utf8');
    expect(content.split('## Intent')).toHaveLength(2);
    expect(content).toContain('## Intent\r\n\r\nA direction');
  });

  it('refuses to pick between two Descriptions for Epic Intent', async () => {
    const content = original + '\r\n## Description\r\nAnother option\r\n';
    const vault = await fixture(content);
    await invoke(vault, acceptEpic, 1);
    expect(await readFile(join(vault, 'Focus Flow', inbox), 'utf8')).toBe(content);
  });

  it('preserves a nonempty Intent and resumes only the move after interruption', async () => {
    const vault = await fixture(original + '\r\n## Intent\r\n\r\nSpecific\r\n');
    await invoke(vault, acceptEpic);
    const path = join(vault, 'Focus Flow', epic);
    const content = await readFile(path, 'utf8');
    expect(content).toContain('## Intent\r\n\r\nSpecific');
    await rename(path, join(vault, 'Focus Flow', inbox));
    await invoke(vault, acceptStory, 1);
    await invoke(vault, acceptEpic);
    expect(await readFile(path, 'utf8')).toBe(content);
  });

  it('places a Story without criteria under its Epic, with inherited tags and no Month rank', async () => {
    const vault = await fixture(candidateNote(firstId, 'FF-1', ['own']));
    expect(await invoke(vault, acceptStory)).toMatchObject({
      command: 'accept story', alreadyAccepted: false,
      entity: { id: firstId, path: 'Focus Flow/' + story, type: 'story', lifecycle: 'epic_backlog',
        epicId: '01990000-0000-7000-8000-000000000003', epicLink: '[[Focus Flow/Epics/FF-6 Epic]]',
        backlogRank: null, sprintRank: null, tags: ['own'], effectiveTags: ['parent', 'own'] },
    });
    await invoke(vault, ['check']);
    expect(await invoke(vault, acceptStory)).toMatchObject({ alreadyAccepted: true });
    await writeManaged(vault, 'Epics/FF-2 Different.md', epicNote().replace('FF-6', 'FF-2').replace('000000000003', '000000000002').replace('a0', 'a1'));
    await invoke(vault, [...acceptStory.slice(0, -1), 'FF-2'], 1);
    await invoke(vault, acceptEpic, 1);
  });

  it('stops before overwriting an external edit between selection and acceptance', async () => {
    const vault = await fixture();
    const repository = new FilesystemWorkNoteRepository(vault, 'Focus Flow');
    const source = await repository.read('Focus Flow/' + inbox);
    const writer = new FilesystemAcceptanceWriter(vault, source!, 'Focus Flow/' + epic);
    const changed = original + 'External edit';
    await writeManaged(vault, inbox, changed);
    await expect(writer.apply({
      kind: 'accept-candidate-as-epic', id: firstId, key: 'FF-1', title: 'Direction',
      path: 'Focus Flow/' + inbox, backlogRank: 'a1',
    })).rejects.toThrow('changed');
    expect(await readFile(join(vault, 'Focus Flow', inbox), 'utf8')).toBe(changed);
    await expect(stat(join(vault, 'Focus Flow', epic))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('leaves a rejected Candidate in Distractions', async () => {
    const vault = await createVault();
    const path = 'Distractions/FF-1 Direction.md';
    const content = candidateNote(firstId, 'FF-1').replace('lifecycle: inbox', 'lifecycle: rejected\n  rejected_at: 2026-09-02T11:00:00Z');
    await writeManaged(vault, path, content);
    await invoke(vault, acceptEpic, 1);
    expect(await readFile(join(vault, 'Focus Flow', path), 'utf8')).toBe(content);
  });

  it('blocks acceptance during a Workspace move', async () => {
    const vault = await fixture();
    await writeFile(join(vault, '.obsidian/plugins/focus-flow/data.json'), JSON.stringify({
      rootFolder: 'Focus Flow',
      pendingRootMove: { sourceRoot: 'Focus Flow', targetRoot: 'Other', templates: { candidate: '', task: '', retrospective: '' } },
    }));
    expect(await invoke(vault, acceptEpic, 1)).toMatchObject({ error: 'Resume the pending Workspace move first.' });
    expect(await readFile(join(vault, 'Focus Flow', inbox), 'utf8')).toBe(original);
  });

  it('resumes the matching Story move only, preserving the managed link and body', async () => {
    const vault = await fixture();
    await invoke(vault, acceptStory);
    const path = join(vault, 'Focus Flow', story);
    const contents = await readFile(path, 'utf8');
    await rename(path, join(vault, 'Focus Flow', inbox));
    expect(await invoke(vault, acceptStory)).toMatchObject({ alreadyAccepted: true });
    expect(await readFile(path, 'utf8')).toBe(contents);
    await writeFile(path, contents.replace('epic_backlog', 'backlog\r\n  backlog_rank: a1'));
    await invoke(vault, acceptStory, 1);
  });

  it.each([
    ['accept', 'story', '--candidate', 'FF-1'],
    ['accept', 'epic', '--epic', 'FF-6', '--candidate', 'FF-1'],
    ['accept', 'epic', '--candidate', '1'],
    ['accept', 'epic', '--candidate', 'FF-1', '--candidate', 'FF-2'],
    ['accept', 'epic', '--title', 'Rename', '--candidate', 'FF-1'],
  ])('rejects invalid arguments %s %s', async (...args) => {
    expect(await invoke(await fixture(), args, 2)).toMatchObject({ command: 'usage' });
  });

  it.each([
    ['duplicate key', 'Inbox/FF-1 Other.md', candidateNote(secondId, 'FF-1')],
    ['duplicate UUID', 'Inbox/FF-2 Other.md', candidateNote(firstId, 'FF-2')],
    ['existing destination', story, 'Unmanaged'],
    ['missing parent', 'Epics/FF-6 Epic.md', 'Unavailable'],
    ['inactive parent', 'Epics/FF-6 Epic.md', epicNote().replace('lifecycle: backlog\n  backlog_rank: a0', 'lifecycle: done\n  completed_at: 2026-09-03T12:00:00Z')],
    ['ambiguous parent', 'Inbox/FF-6 Other.md', candidateNote(secondId, 'FF-6')],
    ['pending operation', 'WORKSPACE-OPERATIONS.md', '---\nfocus_flow: {pending: true}\n---\n'],
    ['pending closure', 'Sprints/DRAFT.md', '---\nfocus_flow: {pending_close: {}}\n---\n'],
    ['pending reopen', 'Sprints/SPR-001.md', '---\nfocus_flow: {pending_reopen: {}}\n---\n'],
  ])('leaves notes unchanged for %s', async (_, path, content) => {
    const vault = await fixture();
    await writeManaged(vault, path, content);
    expect(await invoke(vault, acceptStory, 1)).toMatchObject({ ok: false });
    expect(await readFile(join(vault, 'Focus Flow', inbox), 'utf8')).toBe(original);
    expect(await readFile(join(vault, 'Focus Flow', path), 'utf8')).toBe(content);
  });
});

function io(output: string[], errors: string[] = []): CliIo {
  let sequence = 0;
  return {
    stdout: (value) => output.push(value),
    stderr: (value) => errors.push(value),
    now: () => '2026-09-02T10:00:00+04:00',
    nextId: () => [firstId, secondId][sequence++] ?? secondId,
  };
}

async function createVault(): Promise<string> {
  const vault = await mkdtemp(join(tmpdir(), 'focus-flow-cli-'));
  await mkdir(join(vault, '.obsidian/plugins/focus-flow'), { recursive: true });
  await writeFile(
    join(vault, '.obsidian/plugins/focus-flow/data.json'),
    JSON.stringify({ rootFolder: 'Focus Flow' }),
  );
  return vault;
}

async function writeManaged(
  vault: string,
  relativePath: string,
  content: string,
): Promise<void> {
  const path = join(vault, 'Focus Flow', relativePath);
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, content);
}

function candidateNote(
  id: string,
  key: string,
  tags: readonly string[] = [],
): string {
  return `---
${tags.length > 0 ? `tags: ${JSON.stringify(tags)}\n` : ''}\
focus_flow:
  schema_version: 1
  id: ${id}
  key: ${key}
  type: candidate
  lifecycle: inbox
  created_at: 2026-09-01T10:00:00+04:00
---
# Candidate
`;
}

function storyNote(key: string): string {
  return `---
focus_flow:
  schema_version: 1
  id: ${secondId}
  key: ${key}
  type: story
  lifecycle: backlog
  epic_id: 01990000-0000-7000-8000-000000000003
  epic_link: "[[Focus Flow/Epics/FF-6 Epic]]"
  backlog_rank: a0
  created_at: 2026-09-01T10:00:00+04:00
---
# Ship the smallest slice

## Acceptance Criteria

- [ ] CLI writes a valid Task
`;
}

function epicNote(): string {
  return `---
focus_flow:
  schema_version: 1
  id: 01990000-0000-7000-8000-000000000003
  key: FF-6
  type: epic
  lifecycle: backlog
  backlog_rank: a0
  created_at: 2026-09-01T10:00:00+04:00
---
# Epic
`;
}

function taskNote(): string {
  return `---
focus_flow:
  schema_version: 1
  id: 01990000-0000-7000-8000-000000000004
  key: FF-8
  type: task
  lifecycle: active
  story_id: ${secondId}
  story_link: "[[Focus Flow/Stories/FF-7 Ship the smallest slice]]"
  task_rank: a0
  status: in_progress
  created_at: 2026-09-01T10:00:00+04:00
---
# Verify CLI
`;
}
