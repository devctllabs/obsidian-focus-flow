import { parseDocument } from 'yaml';
import type {
  AcceptCandidateAsEpicPlan,
  AcceptCandidateAsStoryPlan,
  CandidateAcceptanceFields,
  CandidateTriagePlan,
} from './triage-candidate';
import { promotionBodyFields, readBodyFields, sameBodyFields, writeBodyFields } from './work-body-fields';

export function updateTriageProperties(frontmatter: Record<string, unknown>, plan: CandidateTriagePlan): void {
  const managed: unknown = frontmatter.focus_flow;
  if (
    !isRecord(managed) ||
    managed.id !== plan.id ||
    managed.key !== plan.key
  ) {
    throw new Error('Focus Flow Candidate changed before triage.');
  }
  if (matchesPlan(managed, plan)) return;
  const expectedLifecycle = plan.kind === 'reconsider-candidate'
    ? 'rejected'
    : 'inbox';
  if (
    managed.type !== 'candidate' ||
    managed.lifecycle !== expectedLifecycle
  ) {
    throw new Error('Focus Flow Candidate changed before triage.');
  }
  applyPlan(managed, plan);
}

export function acceptCandidateContent(
  content: string,
  plan: AcceptCandidateAsEpicPlan | AcceptCandidateAsStoryPlan,
): string {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  if (!match) throw new Error('Candidate properties changed.');
  const document = parseDocument(match[1]!);
  if (document.errors.length) throw new Error('Resolve the note’s properties before accepting it.');
  const frontmatter = document.toJS() as Record<string, unknown>;
  const body = content.slice(match[0].length);
  const before = { ...(frontmatter.focus_flow as Record<string, unknown>) };
  updateTriageProperties(frontmatter, plan);
  const managed = frontmatter.focus_flow as Record<string, unknown>;
  for (const key of Object.keys(before)) {
    if (!(key in managed)) document.deleteIn(['focus_flow', key]);
  }
  for (const [key, value] of Object.entries(managed)) {
    if (before[key] !== value) document.setIn(['focus_flow', key], value);
  }

  let nextBody = body;
  if (plan.authoring) {
    document.set('tags', validatedTags(frontmatter.tags, body, plan.authoring));
    nextBody = writeBodyFields(body, plan.authoring.bodyFields);
  } else if (plan.kind === 'accept-candidate-as-epic') {
    nextBody = writeBodyFields(body, promotionBodyFields(readBodyFields(body), 'epic'));
  }
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  return `---${eol}${document.toString().replace(/\r?\n/g, eol)}---${eol}${nextBody}`;
}

function validatedTags(current: unknown, body: string, authoring: CandidateAcceptanceFields): string[] {
  const tags = Array.isArray(current) ? current.map(String).map((tag) => tag.replace(/^#/, '')).sort() : [];
  const desired = [...new Set(authoring.tags.map((tag) => tag.trim().replace(/^#+/, '')).filter(Boolean))];
  const fields = readBodyFields(body);
  const staleBody = !sameBodyFields(fields, authoring.expected.bodyFields) && !sameBodyFields(fields, authoring.bodyFields);
  const staleTags = JSON.stringify(tags) !== JSON.stringify([...authoring.expected.tags].sort()) &&
    JSON.stringify(tags) !== JSON.stringify([...desired].sort());
  if (staleBody || staleTags) throw new Error('Candidate changed. Reopen the form to load its latest fields.');
  return desired;
}

function matchesPlan(
  managed: Record<string, unknown>,
  plan: CandidateTriagePlan,
): boolean {
  if (plan.kind === 'accept-candidate-as-epic') {
    return matchesAcceptedEpic(managed, plan);
  }
  if (plan.kind === 'accept-candidate-as-story') {
    return matchesAcceptedStory(managed, plan);
  }
  if (plan.kind === 'reconsider-candidate') {
    return matchesReconsidered(managed);
  }
  return matchesRejected(managed, plan);
}

function matchesAcceptedEpic(managed: Record<string, unknown>, plan: Extract<CandidateTriagePlan, { kind: 'accept-candidate-as-epic' }>): boolean {
  return managed.type === 'epic' && managed.lifecycle === 'backlog' && managed.backlog_rank === plan.backlogRank;
}

function matchesReconsidered(managed: Record<string, unknown>): boolean {
  return managed.type === 'candidate' && managed.lifecycle === 'inbox';
}

function matchesRejected(managed: Record<string, unknown>, plan: Extract<CandidateTriagePlan, { kind: 'reject-candidate' }>): boolean {
  return managed.type === 'candidate' && managed.lifecycle === 'rejected' && managed.rejected_at === plan.rejectedAt && (managed.rejection_reason ?? null) === plan.rejectionReason;
}

function matchesAcceptedStory(managed: Record<string, unknown>, plan: Extract<CandidateTriagePlan, { kind: 'accept-candidate-as-story' }>): boolean {
  const lifecycle = plan.backlogRank === null ? 'epic_backlog' : 'backlog';
  return managed.type === 'story' && managed.lifecycle === lifecycle && managed.epic_id === plan.epicId && managed.epic_link === plan.epicLink && (managed.backlog_rank ?? null) === plan.backlogRank;
}

function applyPlan(
  managed: Record<string, unknown>,
  plan: CandidateTriagePlan,
): void {
  delete managed.distraction_rank;
  if (plan.kind === 'reconsider-candidate') {
    managed.lifecycle = 'inbox';
    managed.inbox_rank = plan.inboxRank;
    delete managed.rejected_at;
    delete managed.rejection_reason;
    return;
  }
  delete managed.inbox_rank;
  if (plan.kind === 'accept-candidate-as-epic') {
    managed.type = 'epic';
    managed.lifecycle = 'backlog';
    managed.backlog_rank = plan.backlogRank;
  } else if (plan.kind === 'accept-candidate-as-story') {
    managed.type = 'story';
    managed.lifecycle = plan.backlogRank === null ? 'epic_backlog' : 'backlog';
    managed.epic_id = plan.epicId;
    managed.epic_link = plan.epicLink;
    if (plan.backlogRank === null) delete managed.backlog_rank;
    else managed.backlog_rank = plan.backlogRank;
  } else {
    managed.lifecycle = 'rejected';
    managed.distraction_rank = plan.distractionRank;
    managed.rejected_at = plan.rejectedAt;
    if (plan.rejectionReason === null) {
      delete managed.rejection_reason;
    } else {
      managed.rejection_reason = plan.rejectionReason;
    }
    return;
  }
  delete managed.rejected_at;
  delete managed.rejection_reason;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
