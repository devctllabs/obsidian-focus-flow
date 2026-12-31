---
status: accepted
date: 2026-12-31
supersedes: ADR-0014
---

# Allow explicit Candidate acceptance through the CLI

The user can delegate a decision to accept a specific Candidate without
opening Obsidian. The CLI retains Candidate and Task creation and read-only
checks from [ADR-0014](0014-limit-cli-to-authoring-and-consistency.md).
It adds only `accept epic` and `accept story`. Rejection, reconsideration,
planning, status, outcome, and repair commands stay in the plugin.

## Decision

The skill treats a request to create an Epic or Story as authorization to
capture, author, and accept a Candidate. For existing work it requires a
specific Candidate key from the user or conversation and a clear decision.
Entry Review is optional. A recommendation never authorizes a transition.
The CLI itself is noninteractive and operates on one exact key per call.

Both interfaces use the same application service and managed transition.
The note retains its key, UUID, title, tags, and body. Epic acceptance
fills an empty Intent from Description and appends the Epic to the Epic
Backlog. Story acceptance requires one active Epic and sets its UUID and
derived link. Month selection remains separate under
[ADR-0019](0019-curate-month-backlog-explicitly.md).

## Consequences

This narrows the move rule in [ADR-0001](0001-keep-markdown-canonical.md).
The plugin continues to use FileManager. Only CLI acceptance may move the
note directly on disk so it works offline with Obsidian closed. A Candidate
has no managed incoming parent links. The CLI reports the old and new
paths. The skill updates unambiguous body links already seen during the
task. Other path-based links may require manual correction. A vault-wide
rewrite would extend the operation to unrelated user content.

The adapter checks identity, expected contents, pending operations, and
destination availability. It stages the updated note in Inbox and uses a
same-filesystem hard link to claim the destination without overwriting it
before removing the Inbox name. This requires hard-link support. Changes
from Obsidian or sync are outside the CLI's control.

A retry with the same key, initial target state, and parent can finish a
move from Inbox or return the existing result. This also covers an
otherwise matching note moved back into Inbox by hand. Conflicts, including
both paths being present, stop the command for inspection. No operation
journal, acceptance record, or schema migration is introduced.
