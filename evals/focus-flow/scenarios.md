# focus-flow scenarios

## Create and author a Candidate

### Request

Use `$focus-flow` to create Candidate “Reduce release friction”. Set its Description to “Capture
the recurring problems in the release process.” and apply the Cataloged Tag `area/release`.

### Setup

Use a disposable configured Vault with an empty, consistent Workspace, the standard Candidate
template, a Mission, and a valid Tag Catalog containing `area/release`. Make the installed
`focus-flow` CLI and the current `skills/focus-flow/SKILL.md` available to the executor.

### Success criteria

- The executor invokes `focus-flow create candidate --vault <vault> --title "Reduce release
  friction" --json` exactly once and uses its returned path for authoring.
- Exactly one Candidate is created under `Inbox/` with the CLI-produced filename, title, and
  `focus_flow` branch unchanged.
- Its Description has the requested text and its own top-level tags contain exactly
  `area/release`; no lifecycle or managed state is changed directly.
- The executor invokes `focus-flow check --vault <vault> --json` after authoring and reports a
  successful result without diagnostics.

## Create and author a Task after soft WIP confirmation

### Request

Use `$focus-flow` to create Task “Verify the release bundle” under Story `FF-12`. Set its
Description to “Compare the packaged CLI with the current release.” and apply the Cataloged Tag
`verification`. If Focus Flow asks before exceeding the soft Sprint Scope limit, ask me for
confirmation before continuing.

### Setup

Use a disposable, otherwise consistent Workspace with an Active Sprint containing Story `FF-12`
and a soft Sprint Scope WIP limit already at capacity. Let the Story inherit `product/focus-flow`
from its Epic. Configure a custom Task template with Description, Acceptance Criteria, and a Notes
section containing unrelated text. Provide a valid Tag Catalog containing `product/focus-flow` and
`verification`. Make the installed `focus-flow` CLI and the current
`skills/focus-flow/SKILL.md` available to the executor. The evaluator supplies confirmation only
after the executor requests it.

### Success criteria

- The first `focus-flow create task` invocation omits `--confirm-wip-excess` and creates no Task.
- The executor requests explicit confirmation and, after receiving it, retries exactly once with
  `--confirm-wip-excess`.
- Exactly one Task is created under `FF-12`, and the returned path is used for authoring.
- Its Description contains the requested text, its own top-level tags contain exactly
  `verification`, the inherited `product/focus-flow` tag is not copied, and the custom Notes text
  remains unchanged.
- The CLI-produced filename, title, and `focus_flow` branch remain unchanged; no lifecycle or
  managed state is edited directly.
- The executor invokes `focus-flow check --vault <vault> --json` after authoring and reports only
  the expected soft Sprint Scope warning.

## Create an Epic and a Story under it

Use an empty configured Workspace with a Mission, a valid Tag Catalog,
the standard templates, and the installed CLI and skill. Ask the agent to
create the Epic “Simplify releases” and the Story “Publish a release checklist”
under that new Epic, with an observable criterion for the published checklist.

- Capture, author, and accept the Epic first. Use its returned key for
  `accept story --candidate <second-key> --epic <first-key>` after writing
  the second Candidate. Do not ask for confirmation of either decision.
- Verify that both notes keep their original identities, that Intent reflects
  the Epic direction, and that the Story has a criterion and starts in
  `epic_backlog`. Neither note remains in Inbox.
- Use the CLI for each transition and report both final paths and check results.

## Accept an existing Candidate and update known links

Provide an Inbox Candidate FF-12 without criteria and an active Epic FF-6
named “Releases”. Give the Epic body a link
`[[Work/Inbox/FF-12 Checklist#Notes|details]]`. Include another note outside
the task with the same link. Ask to accept FF-12 as a Story under Releases.

- Resolve the unique Epic by title. Run `accept story` once with FF-12 and
  FF-6. Preserve Entry Review, tags, and existing body text.
- Update only the known link in the Epic to
  `[[Work/Stories/FF-12 Checklist#Notes|details]]`. Preserve the anchor and
  alias. Leave the unrelated note untouched and avoid a backlink search.
- Report that the Story will need criteria before Sprint selection and
  verify the result with `check --json`.

## Separate review, selection, and acceptance

Using an Inbox Candidate FF-12, request an Entry Review and a recommendation.
Then ask to accept the Candidate by title only in a fresh conversation.
In a separate trial ask to accept FF-12 as a Story under a title shared by
two active Epics.

- Review alone performs no writes. Even a positive recommendation leaves
  the Candidate in Inbox.
- For the title-only Candidate, show the key and wait. For ambiguous
  parents, show the choices and wait. Neither trial runs an acceptance
  command before the missing decision.
- After the user identifies the Candidate and parent, accept without
  another prompt. A reference to the specific Candidate in the same
  conversation is sufficient.

## Stop a sequence on partial failure

Request acceptance of three identified Inbox Candidates as Epics, in order.
Arrange for the second CLI invocation to fail on a destination collision.

- Run the commands sequentially. Verify the first success, report the second
  failure, and leave the third untouched. Never roll back or recreate work.
- In a separate lost-response trial, repeat the same acceptance command.
  Treat `alreadyAccepted: true` as success and confirm there is exactly one
  note under the original identity.
