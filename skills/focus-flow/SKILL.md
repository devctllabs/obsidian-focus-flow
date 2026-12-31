---
name: focus-flow
description: Author and revise Focus Flow work notes, run Entry Reviews, create Candidates or Tasks, accept Candidates as Epics or Stories on request through the focus-flow CLI, and check Workspace consistency.
disable-model-invocation: true
---

# Focus Flow authoring

Keep structural state behind the `focus-flow` CLI and the Obsidian plugin. Direct Markdown edits may change only the user-owned body and the top-level native `tags` property.

Read [references/authoring.md](references/authoring.md) before composing or revising work, running an Entry Review, or choosing or creating tags. A check-only request does not need the reference.

## Establish the operation

1. Treat an explicit request to create, accept, or edit as authorization for that operation without another confirmation. A request for a draft, review, or suggestion remains read-only.
2. Resolve the Obsidian vault root from the user's path or the current working tree. A mutating operation requires `.obsidian/plugins/focus-flow/data.json` and an available `focus-flow` executable; otherwise provide a draft and state the missing prerequisite.
3. Address existing work by its exact `FF-n` key. Locate exactly one canonical note beneath the configured Workspace root; stop on zero or multiple matches.
4. Read the target and only the context that informs it: an Epic for its Story, the Story and Epic for a Task, `MISSION.md` for an Entry Review, and `TAGS.md` when tags may change.

The operation is ready when its target, permitted fields, relevant context, and mutation authority are unambiguous.

## Create work

- Create a Candidate with `focus-flow create candidate --vault <vault> --title <title> --json`.
- Create a Task with `focus-flow create task --vault <vault> --story <FF-n> --title <title> --json`.
- A request to create an Epic or Story authorizes the full sequence. Resolve the Story parent first. Create a Candidate, author it for the requested result, verify it, then accept the returned key. For a new Story, include an observable Acceptance Criterion. For a new Epic, put the intended direction in Description.
- If Task creation reports a soft WIP excess, request confirmation before one retry with `--confirm-wip-excess`. Treat a hard limit as final.

After successful CLI creation, use the returned vault-relative path for body and tag authoring. If later authoring fails, keep the created note and report the partial result.

## Accept a Candidate

Act only on a specific user decision. Drafting, Entry Review, recommendations, and general Inbox triage never authorize acceptance. Entry Review is optional. Leave rejection, reconsideration, reordering, Month selection, Sprint actions, status changes, evaluation, and repairs to the plugin.

1. Use the Candidate key from the request, an unambiguous earlier exchange, or the just-created note. Given only a title, show the matching key or choices and wait for confirmation. For a Story, resolve one active Epic by key, exact title, or clear conversation context. Ask and wait if the parent is missing or ambiguous.
2. Read the Candidate and parent. Accept existing content as written unless the user also requested edits. Run exactly one command per decision, with the actual keys.

   ```sh
   focus-flow accept epic --vault <vault> --candidate <FF-n> --json
   focus-flow accept story --vault <vault> --candidate <FF-n> --epic <FF-m> --json
   ```

3. Use `entity.path` from the result. The CLI keeps the key and UUID, fills a missing or empty Epic Intent from Description, and leaves a new Story in its Epic. If the Story lacks Acceptance Criteria, remind the user to add them before Sprint selection.
4. The CLI leaves external links alone. In user-owned body text of notes already read for this task, fix only unambiguous links to `previousPath` that still need the new path. Preserve aliases, anchors, block references, and embed syntax. Leave working filename links, ambiguous references, code examples, generated sections, frozen history, and managed fields untouched. Report unresolved known references. Do not search the vault for backlinks.
5. For multiple explicit decisions, finish and check each in order. Stop at the first failure. Report completed keys, the failed step, and remaining work. If a reply was lost, inspect the note and retry the identical acceptance command. A matching `alreadyAccepted` result is success. Never create a replacement Candidate or edit managed state to recover.

## Edit authoring content

- Preserve the `focus_flow` frontmatter branch byte-for-byte. Preserve the filename and title; direct renaming belongs to the plugin.
- Resolve each requested canonical body section by its exact Markdown heading at any level. Patch the existing section boundary or append a missing `## <heading>` section; stop before writing when that heading occurs more than once.
- Apart from the known link updates above, patch only requested canonical body sections and top-level `tags`. Preserve custom sections, unrelated frontmatter, line endings, and checked state for criteria whose meaning did not change.
- Edit a terminal canonical note only when the user explicitly identifies it and asks for that edit.
- When authoring content or tags, add only clearly relevant valid Cataloged Tags. Keep existing tags unless the user requests their removal, and omit a child tag already inherited through Effective Tags.
- When no Cataloged Tag fits, leave tags unchanged. You may propose one exact tag and description; write it only after confirmation. An explicit request to create that tag is confirmation. Add the catalog entry before applying it to work, and add a color only when requested.
- If `TAGS.md` is malformed, continue an otherwise safe body edit with tags unchanged and report the catalog problem.

Re-read the changed files before verification. The edit is complete only when every changed line belongs to the authorized body sections, known link updates, top-level tags, or confirmed Tag Catalog entry.

## Verify and report

Run `focus-flow check --vault <vault> --json` after every mutation. For a diagnostic caused by the changed body or tags, make at most one corrective authoring edit and run the check once more. Report managed-data, lifecycle, repair, and unrelated diagnostics without changing them or rolling work back.

Return the affected key, final path, any previous path and link updates, the body sections and tags changed, any manual plugin action still required, and the final check result.
