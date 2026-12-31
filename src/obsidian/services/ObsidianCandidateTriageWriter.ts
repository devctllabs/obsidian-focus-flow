import {
  normalizePath,
  TFile,
  type FileManager,
  type Vault,
} from 'obsidian';
import type {
  CandidateTriagePlan,
  CandidateTriageWriter,
} from '../../application/work/triage-candidate';
import { noteFilename } from '../../domain/note-filename';
import { acceptCandidateContent, updateTriageProperties } from '../../application/work/triage-properties';

export class ObsidianCandidateTriageWriter implements CandidateTriageWriter {
  constructor(
    private readonly vault: Pick<
      Vault,
      'getAbstractFileByPath' | 'createFolder' | 'process'
    >,
    private readonly fileManager: Pick<
      FileManager,
      'processFrontMatter' | 'renameFile'
    >,
    private readonly getRootFolder: () => string,
  ) {}

  async apply(plan: CandidateTriagePlan): Promise<string> {
    const folder = normalizePath(
      `${this.getRootFolder()}/${targetFolder(plan)}`,
    );
    const destinationPath = normalizePath(
      `${folder}/${noteFilename(plan.key, plan.title)}`,
    );
    const source = this.vault.getAbstractFileByPath(normalizePath(plan.path));
    const destination = this.vault.getAbstractFileByPath(destinationPath);
    if (source instanceof TFile && destination !== null) {
      throw new Error('Focus Flow triage destination already exists.');
    }
    const file = source instanceof TFile ? source : destination;
    if (!(file instanceof TFile)) {
      throw new Error('Focus Flow Candidate was not found.');
    }

    await this.ensureFolder(folder);
    if ('authoring' in plan && plan.authoring) {
      await this.vault.process(file, (content) => acceptCandidateContent(content, plan));
    } else {
      await this.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => updateTriageProperties(frontmatter, plan));
    }

    if (source instanceof TFile) {
      await this.fileManager.renameFile(source, destinationPath);
    }
    return destinationPath;
  }

  private async ensureFolder(path: string): Promise<void> {
    const segments = path.split('/');
    for (let length = 1; length <= segments.length; length += 1) {
      const current = segments.slice(0, length).join('/');
      if (this.vault.getAbstractFileByPath(current) === null) {
        await this.vault.createFolder(current);
      }
    }
  }
}

function targetFolder(plan: CandidateTriagePlan): string {
  if (plan.kind === 'accept-candidate-as-epic') return 'Epics';
  if (plan.kind === 'accept-candidate-as-story') return 'Stories';
  if (plan.kind === 'reconsider-candidate') return 'Inbox';
  return 'Distractions';
}
