import { posix } from 'node:path';
import type { ProjectedWorkEntity, WorkIndex } from '../application/indexing/work-index';
import { parsePendingRootMove } from '../application/root/root-workspace';
import { CandidateTriageService } from '../application/work/triage-candidate';
import { parseWorkNote, type WorkEntity, type WorkNoteSource } from '../domain/work-note';
import { FilesystemAcceptanceWriter } from './filesystem-acceptance-writer';
import { normalizeVaultPath, type FilesystemWorkNoteRepository } from './filesystem-vault';

export type AcceptanceRequest =
  | { target: 'epic'; candidate: string }
  | { target: 'story'; candidate: string; epic: string };

interface AcceptanceContext {
  vault: string;
  rootFolder: string;
  storedSettings: unknown;
  repository: FilesystemWorkNoteRepository;
  index: WorkIndex;
}

interface SelectedWork {
  source: WorkNoteSource;
  entity: WorkEntity;
}

function properties(source: WorkNoteSource | null) {
  return (source?.frontmatter as { focus_flow?: Record<string, unknown> } | null)?.focus_flow;
}

function uniqueWork(sources: readonly WorkNoteSource[], key: string): SelectedWork {
  const matches = sources.filter((source) => properties(source)?.key === key);
  const source = matches[0];
  if (!source) throw new Error(`Work item ${key} was not found.`);
  if (matches.length !== 1) throw new Error(`Key ${key} is not unique.`);
  const result = parseWorkNote(source);
  if (!result.ok) throw new Error(`Work item ${key} is invalid. Run focus-flow check.`);
  if (sources.some((other) => other !== source && properties(other)?.id === result.entity.id)) {
    throw new Error(`Identity for ${key} is not unique.`);
  }
  return { source, entity: result.entity };
}

function parentEpic(sources: readonly WorkNoteSource[], key: string, root: string) {
  const parent = uniqueWork(sources, key);
  if (parent.entity.type !== 'epic' || parent.entity.lifecycle !== 'backlog' ||
      posix.dirname(parent.source.path) !== `${root}/Epics`) {
    throw new Error(`${key} must be an active Epic in the Epic Backlog.`);
  }
  return parent;
}

async function readWorkspace(context: AcceptanceContext, root: string) {
  if (parsePendingRootMove(context.storedSettings)) throw new Error('Resume the pending Workspace move first.');
  const journal = await context.repository.read(`${root}/WORKSPACE-OPERATIONS.md`);
  if (properties(journal)?.pending) throw new Error('Resume the pending Workspace operation first.');
  const sources = await context.repository.list();
  for (const source of sources) {
    if (!source.path.startsWith(`${root}/Sprints/`)) continue;
    const managed = properties(source);
    if (managed?.pending_close || managed?.pending_reopen) throw new Error('Resume the pending Sprint operation first.');
  }
  return sources;
}

function matchesTarget(entity: WorkEntity, parent?: SelectedWork) {
  if (!parent) return entity.type === 'epic' && entity.lifecycle === 'backlog';
  return entity.type === 'story' && entity.lifecycle === 'epic_backlog' &&
    entity.epicId === parent.entity.id && entity.epicLink === `[[${parent.source.path.replace(/\.md$/, '')}]]`;
}

function hasCandidateFields(source: WorkNoteSource) {
  const managed = properties(source);
  return ['inbox_rank', 'distraction_rank', 'rejected_at', 'rejection_reason']
    .some((field) => managed?.[field] !== undefined);
}

function isInboxCandidate(work: SelectedWork, path: string) {
  return work.source.path === path && work.entity.type === 'candidate' && work.entity.lifecycle === 'inbox';
}

export async function acceptCandidate(context: AcceptanceContext, request: AcceptanceRequest) {
  const root = normalizeVaultPath(context.rootFolder);
  const sources = await readWorkspace(context, root);
  const work = uniqueWork(sources, request.candidate);
  const parent = request.target === 'story' ? parentEpic(sources, request.epic, root) : undefined;
  const filename = posix.basename(work.source.path);
  const previousPath = `${root}/Inbox/${filename}`;
  const destination = `${root}/${parent ? 'Stories' : 'Epics'}/${filename}`;
  const writer = new FilesystemAcceptanceWriter(context.vault, work.source, destination, parent?.source);
  const alreadyAccepted = matchesTarget(work.entity, parent) && !hasCandidateFields(work.source);
  if (alreadyAccepted) {
    if (work.source.path === previousPath) await writer.move();
    else if (work.source.path !== destination) throw new Error('Unexpected location for accepted work.');
    await context.index.refresh();
  } else {
    if (!isInboxCandidate(work, previousPath)) {
      throw new Error(`${request.candidate} is not an Inbox Candidate or a matching accepted ${request.target}.`);
    }
    const service = new CandidateTriageService(writer, context.index);
    if (parent) await service.acceptAsStory(work.entity.id, parent.entity.id);
    else await service.acceptAsEpic(work.entity.id);
  }

  const entity = verifiedResult(context.index, destination, work.entity.id, parent);
  return { entity, previousPath, alreadyAccepted };
}

function verifiedResult(index: WorkIndex, destination: string, id: string, parent?: SelectedWork) {
  const snapshot = index.getSnapshot();
  const entity = snapshot.entities.find((item): item is ProjectedWorkEntity =>
    item.type !== 'sprint' && item.path === destination && item.id === id && matchesTarget(item, parent));
  if (snapshot.phase !== 'ready' || !entity) throw new Error('Could not verify acceptance. Run focus-flow check before retrying.');
  return entity;
}
