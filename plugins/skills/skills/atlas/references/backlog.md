# Backlog

The backlog is one ordered list of work items for a project. Sessions and the operator read and change the same list. Use `backlog`; it reaches this session's project only, and a session with no project has no backlog. A sub-agent has the tool too: its actor and its claim are the session. Item numbers never change. Every session of the project sees who holds an item and which files, so look at the claims before you start work.

## Work on an item

1. `list` shows the open items in rank order. `read` shows one item with its evidence, its decision and its history.
2. `claim` the item before you change code. `area` names the files or folders you will change, as paths from the repository root.
3. Open the pull request. An item follows its pull request: an open one puts it in review, a merge ships it, a close puts it back.
4. If you stop without a pull request, `release` the item with a `note` for the next session.

```json
{ "action": "claim", "item": 12, "area": ["apps/api/src/agent", "packages/core/src/x.ts"] }
```

A claim is refused when another session holds the item, or works in files that overlap your area. The result names that session. Take another item.

A session that holds exactly one item in progress links the pull request it opens on its own. With more than one, link it: `update` with `pullRequest: { "repo": "owner/repo", "number": 7 }`.

## Add a finding

Search before you add, so nothing is there twice: `list` with `query` and `routine: "all"`. A query searches every state, dropped items included.

`add` takes a `title` and a `problem`. Give `evidence` as `path:line`, so the next session can check it. The item goes to the end of the list; `place` puts it at `"top"`, `"bottom"`, `{ "before": 3 }` or `{ "after": 3 }`.

`report` keeps a long text on the item, up to 100,000 characters. Put the full report of a sub-agent there, because it is lost with the session otherwise. A sub-agent can add its own findings and reports: say so in its brief.

## Rule a finding out

`update` with `state: "dropped"` and a `reason`. The item stays in the list with the reason, so a later run does not report it again. Do not delete or rewrite it.

Add `basis` when the reason depends on the code: `{ "commit": "c4fe593f9", "files": ["apps/web/src/theme.ts"] }`. Before you report a finding that was dropped, run `git diff --stat <commit> -- <files>`. When those files have changed, check the finding again. Reopen the item if it holds now, or drop it again with the new commit.

`state: "shipped"` closes an item that needs no pull request. `state: "found"` reopens a closed item.

## Ask the operator

`ask` puts one question on an item: `question`, two to eight `options`, the `recommended` one and `why`. Write it so the operator can answer it without this conversation.

The claim ends, and no session holds the item while it waits. The operator answers in the Atlas app. The answer arrives as a message in the main thread of the session that asked, so do other work or end your turn. A sub-agent that asked gets no answer itself: it continues, or names the question in its final answer. Never poll.

## Routines

In a routine run, `list` shows the items of that routine and `add` gives the new item to it. `routine` names another routine id, `all` (with `list` only) or `none`. The backlog of a routine replaces a record file in the repository.
