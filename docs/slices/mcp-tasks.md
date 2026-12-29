# Slice: MCP tasks

Status: **built**.

An MCP server that speaks revision `2026-07-28` may answer `tools/call` with a task instead of a
result. Before this slice Atlas lost the task id and the work ran unseen. Now the call returns at
once, the control plane follows the task with no model turn, no held session and no awake sandbox,
and the end of the task wakes the thread exactly once with the result as untrusted data. The
operator can see and stop an open task.

## How it moves

1. **The load decides the protocol.** `mcpToolsResource` probes each non-proxied `http` server once
   with a pinned `server/discover` (`@modelcontextprotocol/client@2.6.0`, negotiation pinned, no
   `auto`). A modern server records `protocol: 'modern'` and the discover result in the tools
   snapshot. A server that is not on that revision falls through to today's `HttpClient` with the
   exact requests it already got. A 401 keeps meaning sign-in and an outage keeps meaning transient.
2. **The call.** Only a main-thread call to a non-proxied `http` server whose snapshot row is modern
   declares `io.modelcontextprotocol/tasks`; it goes through `tasks.callTool`. A task answer writes
   one `McpTask` row through `PodMcpControl.task` and returns the accepted-as-task text. A server
   answer stays a normal result. Stdio, Mac-proxied servers and sub-agent threads behave as before.
3. **The row is the truth.** `McpTask` (`packages/db/src/prisma/schema/sessions/mcp-task.prisma`)
   holds the session, thread, tool call id, server, server URL, tool, task id, discover result,
   status, status message, cadence, next poll, lease, unknown-since, cancel flag and ending. A second
   call that returns a task id already open in the session for the same server reuses that row; two
   servers may hand out the same task id, so the open-row lookup is scoped by server. No token or
   header is stored. `unknownSince` counts only consecutive unknown-task answers, so an outage never
   eats into the 5-minute grace.
4. **The poller.** `McpTaskPoller` (`apps/api/src/agent/mcp-tasks/poller.ts`) runs on every API
   instance with the agent host. It claims due rows with `FOR UPDATE SKIP LOCKED` and a 60 s lease,
   then runs each check on its own: it claims again as soon as a check slot is free (8 at a time, 10
   rows a claim), so one slow server never delays the others. It writes the outcome fenced on the
   lease owner, sleeps until the earliest `nextPollAt` at most 20 s (a ring that lands during a tick
   is kept for the next one), stops claiming on shutdown, waits for the checks in flight and releases
   its leases. An idle fleet costs one indexed query per 20 s per instance. One check is bounded by
   `MCP_TASK_CHECK_TIMEOUT_MS` (15 s) per server request, well under the lease.
5. **The check.** `checkMcpTask` (`check.ts`, split into `check-write.ts`, `check-cancel.ts` and
   `check-link.ts`)
   resolves the server entry and the token by session id at each check, never from the row. A token
   that is `unavailable` or `refused` keeps the task open with the reason. A `sign-in` token is not a
   refusal: the check goes out with no bearer, exactly as a live call does, so a header-authenticated
   or local server is followed, and a 401 shows "Needs a sign-in". It follows the server's
   `pollIntervalMs` (1–30 s, default 2 s), backs off to 30 s after a failure, and keeps network
   errors, 5xx and a needed sign-in as a status message on an open task. A removed server, a changed
   URL, an unknown task for 5 minutes and an open task at 7 days end as `unknown`; `input_required`
   with a link keeps the task open (see "A task that asks for a page"), and any other
   `input_required` ends as failed with the server's question and a `tasks/cancel`. The 7-day limit is checked before
   the network attempt, so a task that only ever fails still ends. A server may deliver a result once
   (Cubix does this for a one-time secret), so a failed save of the ending is tried again for about
   4 s in the same check. A host that dies between the read and the save still loses such a secret.
6. **The ending.** `finishMcpTask` ends the row and posts the `mcp-task-ended` inbox event in one
   transaction, so the row and the wake cannot disagree. The event carries server, tool, task id,
   tool call id, start, outcome, an optional `reason` and the server's own `text`. The thread reads
   `mcpTaskEndedBlock`: Atlas's notice (outcome, duration, and what to do about a stop, an expiry or
   a vanished server) in the system-notice lane, and only the server's own text inside a
   `mcp:<server>` untrusted envelope, rendered by the same renderer a normal call uses. Nothing the
   server supplied is said without an envelope, and an empty result adds no envelope at all.
7. **Stop and the view.** `sessions.stopMcpTask` ends the row at once with outcome `stopped` behind
   the same owner check as the other session procedures and leaves a best-effort `tasks/cancel` for
   the poller, rung at once through `ringMcpTasks()`. Archiving a session ends its open tasks without
   a wake. The session view carries `mcpTasks` (open rows only, sent from stream version `STREAM_MCP_TASKS_VERSION`, because an installed client
   that predates the field refuses a view that carries it) and is announced when a row opens, its status
   or its message changes.
   clients read it: an own "MCP tasks" section in the details panel, "Running on the server" on the
   call row, and one transcript line at the end. The rows, the stop state and the line are shared
   (`packages/client/src/session/mcp-task-*.ts`, `packages/client/src/transcript/mcp-task-ended-line.ts`,
   `packages/tool-view/src/tools/mcp.ts`); web, iOS and the TUI only render them.

The single writer and the replica are in the `docs/architecture.md` §6 table.

## A task that asks for a page

A server may answer `tasks/get` with `input_required` and one or more URL elicitations: the operator must
open `https` pages, for example to approve a change. Atlas shows the links and keeps following the task.
- **What counts as a link.** `mcpTaskLinksOf` accepts up to 16 (`MCP_TASK_LINKS_LIMIT`)
  `elicitation/create` requests with `mode: 'url'` and an `https` URL without a user name or password.
  One request that Atlas cannot serve, or more than the limit, makes the whole task fail as before,
  because the task cannot finish without it. Forms are not supported.
- **The row.** `McpTask.link` holds the links the server waits for: key, URL and message.
  `McpTask.linkAnswer` holds every answer of the task: key, action and whether the server has it. One
  link or answer is stored as an object and several as a list, so an API instance from before lists
  still reads a task with one link. The operator's answer and the poller's writes take the row lock
  first, and the answer is checked against the links under that lock, so neither loses the write of
  the other. A key is answered once: the server may keep the task on `input_required` with
  the same key after `accept`, and the poller does not answer or notify again.
- **The answer.** `sessions.answerMcpTask` is owner-checked, saves the answer to one key and rings the
  poller, which sends all unsent answers in one `tasks/update` before its next `tasks/get`. An answer
  that arrives during a check is sent right after it (`claimedPollAt`). A failed send is tried again at
  each check.
  `accept` means that the operator opened the page. A decline after an `accept` ends the task as
  `stopped` with a `tasks/cancel`, because the key is already answered. No agent tool reaches this.
- **What the operator sees.** One card per link above the composer on web, Mac, iOS and the TUI: the server, the
  tool, the message as plain text, the host, the full URL, Open and Decline. The card stays after a
  click and goes when the task moves on. The operator's own browser opens the page. Atlas never
  fetches it.
- **Needs you.** An idle session with an open link has the status `waiting-for-operator`
  (`statusWithOpenLink`), in the list and in the session. The first check that finds a new link sends one
  `waiting-for-you` notification.
- **An installed client.** Before `STREAM_MCP_TASK_LINKS_VERSION` a client gets one link at a time in
  `link`, the first one that was not opened. Before `STREAM_MCP_TASK_LINK_VERSION` it gets the messages
  and the URLs as the status message of the task in its details panel.
- **What Atlas declares.** `tools/call` from a main thread and each `tasks/*` request declare
  `elicitation.url`, never `elicitation.form`. A server may then ask inside the call instead of in a
  task (`input_required` on `tools/call`). Atlas cannot follow that, so it calls again without the
  declaration and gets the answer such a server gives today. An API instance from before
  `tasks/update` cancels a task on `input_required`, which denies the request, so this declaration
  shipped one deploy after the handling.

## Where the code is

| Piece                    | Path                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| States and decisions     | `packages/core/src/mcp/{task,task-status,task-link}.ts`                                                                |
| Ending copy              | `packages/core/src/mcp/task-copy.ts`                                                                                   |
| Ending block             | `packages/core/src/assembly/rules/mcp-task-ended-block.ts`                                                             |
| View schemas             | `packages/protocol/src/session-mcp-tasks.ts`                                                                           |
| Row and transaction port | `packages/control/src/mcp-task-port.ts`, `packages/control/src/mcp-task-ops.ts`                                        |
| Stores                   | `packages/control/src/postgres/postgres-mcp-task*.ts`, `packages/control/src/testing/memory/memory-mcp-task*.ts`       |
| Control plane methods    | `packages/control/src/control-plane.ts`                                                                                |
| Modern client and calls  | `plugins/mcp/src/pod/{modern,modern-task,connect-modern,task-answer,resources,bridge-tool}.ts`                         |
| Host wiring              | `apps/api/src/agent/config/mcp-control.ts`, `compose.ts`                                                               |
| Poller and its check     | `apps/api/src/agent/mcp-tasks/{check,check-write,check-cancel,check-link,link-notice,poller,ring,mcp-tasks.module}.ts` |
| Stop and answer          | `apps/api/src/api/platform/sessions/sessions.router.ts`                                                                |
| Link card wording        | `packages/client/src/session/mcp-task-link.ts`                                                                         |

## Proof

- The pure decisions are table-tested in `packages/core/src/mcp/__tests__/task.spec.ts`.
- Claim, lease, fence, dedupe, stop, archive, release and the next-check time run against both the
  in-memory and the Postgres store (`packages/control/src/testing/conformance/conformance-mcp-tasks.ts`).
- One check is spec'd against a stubbed `tasks/get` in `apps/api/src/agent/mcp-tasks/__tests__/check.spec.ts`:
  a completed result, an `isError` result, a working cadence with an announced message, an unavailable
  token that keeps the task open and then polls with the fresh one, a sign-in token that polls with no
  bearer, a 401 that names the sign-in, the unknown-task grace, and a removed server.
- The poller is spec'd in `apps/api/src/agent/mcp-tasks/__tests__/poller.spec.ts` against a stub task
  server: it claims the next task while another check is in flight, keeps a ring that lands mid-tick,
  and bounds one check well below the lease.
- Two pollers on one Postgres database check each task one at a time and end it once
  (`apps/api/src/agent/mcp-tasks/__tests__/two-pollers.spec.ts`).
- A task followed across expiring access tokens keeps going against a fake authorization server that
  rotates refresh tokens and rejects reuse: the poller refreshes at each check, no refresh token is
  ever sent twice, and the task ends with the result
  (`apps/api/src/agent/mcp-tasks/__tests__/token-expiry.spec.ts`).
- The plugin is spec'd against a real `@modelcontextprotocol/server/ext/tasks` modern server
  (`plugins/mcp/src/pod/__tests__/modern-tasks.spec.ts`), against a plain call that must not carry the
  extension (`plain-call-protocol.spec.ts`), and against a legacy server whose tool call request
  sequence is asserted byte for byte, with the single discover probe confined to the load
  (`plugins/mcp/src/pod/__tests__/legacy-sequence.spec.ts`).
- `apps/api/src/agent/__tests__/faults/handoff-mcp-task.fault.spec.ts` runs the real poller in the rig
  host against a real local task server: the model starts a task and ends the turn, the host drains,
  is SIGKILLed with a check in flight, or the pod restarts, and the thread wakes exactly once with the
  result. The woken turn's assembled prompt is asserted to carry Atlas's notice without the server's
  text and that text inside the `mcp:docs` envelope.
- A link is followed end to end against a local server that behaves like Cubix
  (`apps/api/src/agent/mcp-tasks/__tests__/link-flow.spec.ts`): approved, denied on the page, declined,
  expired, stopped, the same key seen again after `accept`, a server that is down for the answer, and
  an API restart. `handoff-mcp-task-link.fault.spec.ts` drains, SIGKILLs and restarts the pod while the
  link waits. The stores share `conformance-mcp-task-links.ts`.

## Out of scope

A host that predates this slice refuses the `mcp-task-ended` inbox event and consumes it. That can
lose a result only when a task starts and ends while the first deploy replaces the old instances.

`packages/sdk` (it does not declare the extension), `subscriptions/listen`, an
agent-facing stop tool, and answering a form or any other `input_required` that is not a link.
