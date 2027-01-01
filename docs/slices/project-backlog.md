# Project backlog

One ordered list of work items for each project. Agents and the operator read and change the same
list. Every item can belong to a routine, so each routine has its own backlog inside the list of the
project. Any session of the project can use it.

Requested by the operator on 2027-01-01. Status: **in progress**. §9 lists the PRs.

## 1. Goal and acceptance

1. Two sessions claim the same item at the same time. Exactly one gets it, and the other is told who
   has it.
2. A tool call that the host retries does not add an item twice.
3. An archived or failed session gives its claim back. A session that sleeps, or that moves to
   another host, keeps it.
4. A merged pull request ships the item. A closed one puts the item back with a note.
5. The operator answers a question in the UI, and the next session reads the answer.
6. A change shows on every open screen without a reload, and nothing polls.
7. A session cannot claim an item that changes the same files as an item another session works on.
8. A ruled-out finding stays in the list with its reason, so a routine needs no record file in the
   repository.

## 2. What exists today

**Routine files.** The Atlas routines keep their backlog and their ruled-out findings in
`.atlas/routines/*.md`. They open a pull request to claim work, so that two runs do not change the
same code. The backlog replaces both.

**Routines** have the shape that the backlog copies. The rows and the domain logic live in
`packages/control` (`routine-crud.ts`, `routine-service.ts`), the wire schemas in
`packages/protocol/src/routines.ts`. Two callers use the same logic:
- A client calls the `routines` tRPC router (`apps/api/src/api/platform/sessions/routines.router.ts`).
- An agent calls the `routine` tool (`plugins/routines`), which reaches `PodControl.routines`
  (`packages/plugin-sdk/src/routines.ts`), then `podControlOf` (`packages/host/src/holder/pod-control.ts`),
  then `localPodControlOf` (`apps/api/src/agent/control/local-pod-control.ts`).

`podControlOf` gives each write a step key. `onceInReceipt` stores the result under that key in the
transaction of the write, so a retried call returns the first result.

**Pull requests.** Every transport writes through `GithubPrStore`, which ends in `writePrStateRow`
(`packages/github/src/github-pr-state-row-write.ts`). That function already finds the sessions that
track the pull request, by branch (`SessionBranch`) or by number (`SessionPullRequest`), and
announces them in the same transaction. It is the one place where a pull request changes state, so
it is where an item moves.

**Archive and failure.** Every archive goes through `archiveIn` (`packages/control/src/session-ops.ts`),
nested teammates included. A failure is an event in the record. `appendIn`
(`packages/control/src/append-ops.ts`) folds it into the session view in the append transaction. A
sleep or a host handoff writes neither.

**Live lists.** The sessions stream is open on every client. A `projects-changed` frame on it tells a
client to read the project list again. It starts as a Postgres `NOTIFY` in the writing transaction.

## 3. Decisions

| #   | Decision                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | The control plane is the only writer. `packages/core/src/backlog` decides every change as pure code, and `packages/control` loads, applies and stores it.   |
| D2  | An item is named by its project and a number (`#12`). Agents and people use the same name, and there is no second id.                                       |
| D3  | One advisory lock per project covers every write. Claims are atomic, numbers and ranks cannot collide, and the write volume is a few rows a minute.         |
| D4  | A claim belongs to a session, not to a thread. It has no expiry: a session that sleeps for a day still holds it. The operator can release it.               |
| D5  | A claim ends in the transaction that archives the session or records its failure. No sweep looks for dead claims.                                           |
| D6  | A question for the operator ends the claim. The answer gives the item back to the session that asked, as in D14.                                            |
| D7  | An item keeps the link to its last pull request, with its state. A reopened pull request therefore finds its item again.                                    |
| D8  | A pull request links itself when the session that opened it holds exactly one item in progress. With more than one, the agent names the item.               |
| D9  | Nothing deletes an item. A dropped item keeps its reason, and the list can be searched, so a ruled-out finding stays ruled out.                             |
| D10 | Live updates use the sessions stream that every client already holds: a `backlog-changed` frame names the project, and the client reads that backlog again. |
| D11 | An item is stored once, in its project, with the routine that owns it or none. A run sees and adds items of its own routine unless it asks for more.        |
| D12 | A claim names the files or folders it will change. It is refused when that area overlaps with an item that another session works on.                        |
| D13 | A project can limit how many items are in progress or in review (`Project.backlogLimit`). No limit is the default. The factory settings will set it.        |
| D14 | An answer is an ordinary operator message to the session that asked, posted in the transaction that stores the answer and gives that session the claim.     |
| D15 | When that session is archived, the answer restores it. When it cannot be restored, a new session of the same routine gets the item and the answer.          |
| D16 | An item keeps the session that found it, the one that asked and the last one that worked on it. Each one opens its transcript.                              |
| D17 | The operator can talk about any item: in a session it has, or in a new one that gets the item as context and does not claim it.                             |
| D18 | `backlog.decisions` returns the open questions of every project of the user, so an answer does not need the page of one project.                            |
| D19 | An item can hold a long `report`, because the report of a sub-agent is lost with its session. The list leaves it out, and the search reads it.              |
| D20 | A drop can name the commit and the files that it depends on (`basis`). When those files have changed since, a session can look at the finding again.        |

## 4. States

```mermaid
stateDiagram-v2
  [*] --> found: add
  found --> in_progress: claim
  in_progress --> found: release, archive, failure
  in_progress --> in_review: pull request opens
  in_review --> found: pull request closes
  in_review --> shipped: pull request merges
  found --> needs_decision: ask
  in_progress --> needs_decision: ask
  in_review --> needs_decision: ask
  needs_decision --> in_progress: answer, the asking session has it again
  needs_decision --> found: answer, the asking session cannot take it
  needs_decision --> in_review: answer, pull request still open
  found --> dropped: drop
  in_progress --> dropped: drop
  dropped --> found: reopen
  shipped --> found: reopen
```

Rules that the picture does not show:
- Only `in progress` and `in review` can have a holder. `in progress` always has one.
- A claim of an item that this session already holds changes nothing and succeeds.
- An item in review whose session is gone can be claimed. It stays in review, so a later run can
  repair the pull request and no other session touches it.
- When a session ends with an open pull request, the item stays in review without a holder.
- While another session holds an item, a session cannot drop, ship, ask about or link it. It can
  still edit the text and the rank. The operator can do everything.
- A merge ships the item from every open state, also when a question is still open.
- A pull request event never changes a shipped or a dropped item. Its stored state still follows.
- An agent can ship an item that needs no pull request.
- An item occupies its area while it is in progress, and while its pull request is open. A session
  does not collide with its own items. The holder can claim again to change the area.
- An area is a list of paths from the repository root. A folder covers everything in it, and `*` and
  `**` work. Two areas overlap when one path can contain the other.
- The limit counts items in progress and in review. Taking over an item that is already in review
  does not add to it.
- A link of a pull request is never refused for the area or the limit: the work exists already.

**An answer acts once.** The project lock covers the answer, the claim and the message. A question
takes one answer: the same answer sent again changes nothing, and another one is refused. When the
area or the limit refuses the claim, the answer still reaches the session, and the message tells it
to claim the item first.

**What counts as failed.** The session status `failed`, `start-failed` or `setup-failed`, with no
turn open and no message waiting that will start the session again. The message of a failed start
does not count. A missing or used-up credential is not a failure: the session
waits for the operator and resumes, so it keeps its claim. When the operator retries a failed
session, it claims the item again.

## 5. Data

`BacklogItem`: key `(projectId, number)`. `routineId, title, problem, evidence, report, position,
state, reason` (why it was dropped), `basis {commit, files}` (what the drop depends on),
`sessionId, claimedAt` and `area` (the claim), `prRepo, prNumber, prState`, `decision`, `createdAt,
updatedAt, closedAt`.

`decision` holds the last question as JSON: `question, options, recommended, why, askedAt, askedBy`
and `answer {option, text, at}`. Earlier questions stay in the history.

`BacklogEntry`: the history, append-only. `kind, actor` (operator, session, github or atlas),
`sessionId, note, at`.

Both tables cascade from `Project`. A deleted routine leaves its items in the project without an
owner. `position` is a float between its neighbours. When a gap is used
up, the write spreads the open items out again under the same lock.

**Lock order.** Session row, then the pull request lock of the repository (`gh-pr:<repo>`, the one
the webhook path holds), then the lock of the head branch (`gh-pr-head:<repo>:<branch>`), then the
backlog lock. Each path takes them in that order: a claim locks its session first, so it cannot pass
an archive that is in flight. A link takes the pull request lock first, so a merge that arrives at
the same time is either read by the link or finds the link.

**Automatic links.** `writePrStateRow` links a pull request when it appears or reopens and the
sessions on its head branch hold one waiting item. When the webhook comes before the branch is
known, the append that records the branch links it, if the session first saw the branch after its
claim. Both take the lock of the head branch before they look, so one of them always sees the
other. A session that checks out an older pull request while it works on an item can link that one.
The agent or the operator corrects it with a link to the right one.

**Tracking.** The sweep keeps the pull request of every open item tracked for its project owner
(`renewBacklogPullTargets`), so a merge ships the item also when its session and every subscription
are gone.

## 6. Agent tool

One tool, `backlog`, for the project of the session. In a run of a routine, `list` shows the items
of that routine and `add` gives it the new item. `routine` names another routine, `all` or `none`.
A sub-agent has the tool, and every action works in it: it reads the dropped items and adds its own
findings. The actor and the claim are the session of the calling thread. The answer to its `ask` goes
to the main thread of the session.

| Action    | Needs                                               | What it does                                                                                              |
| --------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `list`    | nothing                                             | The open items in rank order. `query` and `states` search every item, dropped ones included.              |
| `read`    | `item`                                              | One item with its evidence, its report, its decision and its history.                                     |
| `add`     | `title`, `problem`                                  | Add an item, at the end or at `place`.                                                                    |
| `update`  | `item` and one other field                          | Change the text, the routine or the rank. Link a `pullRequest`. Set `state` to dropped, shipped or found. |
| `claim`   | `item`, `area`                                      | Take the item for this session, or learn who has it or who works in the same files.                       |
| `release` | `item`                                              | Give the item back, with a `note` for the next session.                                                   |
| `ask`     | `item`, `question`, `options`, `recommended`, `why` | Put a question to the operator. The claim ends.                                                           |

## 7. Surfaces

- **Web and Mac:** a page for each project, with a filter by routine, and the same list for one
  routine on its page under Routines. Items that need a decision come first, each with its options
  and the answer field. The open items follow in rank order, then the closed ones.
- **iOS:** the same list, the item, the answer, add, edit, reorder and drop.
- **Start a session on it:** the API creates the session, gives it the claim and posts the first
  message in one transaction.
- **TUI:** `/backlog` lists the items and shows one. It does not edit or answer.

The factory page comes later and reuses the web list component.

## 8. Out of scope

An importer for the Cubix branch, a push notification for a question, more than one assignee,
due dates, estimates, and a backlog for a session without a project. Also a `reverted` state for a
pull request, because GitHub reports a revert as one more pull request, and a check that reopens a
dropped item when the files of its basis change. An agent compares the basis itself.

## 9. PRs

| PR  | Holds                                                                                             |
| --- | ------------------------------------------------------------------------------------------------- |
| 1   | This spec, the rules in `core`, the tables, the store, and claims that end on archive and failure |
| 2   | The `backlog` router, the live frame and `start`                                                  |
| 3   | The sessions of an item, answers that wake the asking session, and the open decisions of a user   |
| 4   | Pull requests: the link, the automatic link and the moves, through the webhook path               |
| 5   | The web and Mac page                                                                              |
| 6   | The agent tool, after the page that can answer its questions                                      |
| 7   | The iOS screens                                                                                   |
| 8   | `/backlog` in the TUI: a list that you can read, without edits or answers                         |

## 10. Live check

Run in production on 2027-01-01, on release `2d5b215b7`, in a throwaway project with a real model.

| Check                                                                   | Result                                                                            |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| A session searches the backlog, closed items included, and adds an item | Added #1 with its report                                                          |
| Two sessions claim #1 at the same time                                  | One got it. The other was refused and told which session has it                   |
| The holder asks a question, and the operator answers on byatlas.io      | The claim ended. The answer started a turn in the asking session 0.3 s after send |
| The asking session acts on the answer                                   | Once: it claimed, edited and released the item                                    |
| A second, different answer to the same question                         | Refused, and the session got no message                                           |
| A new session reads the item                                            | It stated the decision                                                            |
| The sandbox of the holder sleeps                                        | The claim stayed                                                                  |
| The holder is archived                                                  | The item returned to `found`, and the open page showed it without a reload        |
| A read-only sub-agent lists the backlog and adds an item                | Added #2, recorded under its session                                              |

Not checked in production: a pull request that moves an item, and a failed session that gives its
claim back. Specs cover both, the first through the webhook path.
