# Slice: MCP tasks (backend)

Status: **built, not yet merged**. The client UI is a later step.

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
   status, status message, cadence, next poll, lease, failing-since, cancel flag and ending. A second
   call that returns a task id already open in the session reuses that row. No token or header is
   stored.
4. **The poller.** `McpTaskPoller` (`apps/api/src/agent/mcp-tasks/poller.ts`) runs on every API
   instance with the agent host. It claims due rows with `FOR UPDATE SKIP LOCKED` and a 60 s lease,
   polls outside the transaction, writes the outcome fenced on the lease owner, sleeps until the
   earliest `nextPollAt` (at most 20 s), is rung locally when a task is started, stops claiming on
   shutdown, lets the request in flight finish and releases its leases. An idle fleet costs one
   indexed query per 20 s per instance.
5. **The check.** `checkMcpTask` resolves the server entry and the token by session id at each check,
   never from the row. It follows the server's `pollIntervalMs` (1–30 s, default 2 s), backs off to
   30 s after a failure, and keeps network errors, 5xx and a needed sign-in as a status message on an
   open task. A removed server, a changed URL, an unknown task for 5 minutes and an open task at 7
   days end as `unknown`; `input_required` ends as failed with the server's question and a
   `tasks/cancel`.
6. **The ending.** `finishMcpTask` ends the row and posts the `mcp-task-ended` inbox event in one
   transaction, so the row and the wake cannot disagree. The event carries server, tool, task id,
   tool call id, start, outcome and text. The thread reads a system notice plus the result in a
   `mcp:<server>` untrusted envelope, rendered by the same renderer a normal call uses.
7. **Stop and the view.** `sessions.stopMcpTask` ends the row at once with outcome `stopped` behind
   the same owner check as the other session procedures and leaves a best-effort `tasks/cancel` for
   the poller. Archiving a session ends its open tasks without a wake. The session view carries
   `mcpTasks` (open rows only) and is announced when a row opens, its status or its message changes.

The single writer and the replica are in the `docs/architecture.md` §6 table.

## Where the code is

| Piece                    | Path                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| States and decisions     | `packages/core/src/mcp/task.ts`                                                                                  |
| Ending copy              | `packages/core/src/mcp/task-copy.ts`                                                                             |
| Ending block             | `packages/core/src/assembly/rules/mcp-task-ended-block.ts`                                                       |
| View schemas             | `packages/protocol/src/session-mcp-tasks.ts`                                                                     |
| Row and transaction port | `packages/control/src/mcp-task-port.ts`, `packages/control/src/mcp-task-ops.ts`                                  |
| Stores                   | `packages/control/src/postgres/postgres-mcp-task*.ts`, `packages/control/src/testing/memory/memory-mcp-task*.ts` |
| Control plane methods    | `packages/control/src/control-plane.ts`                                                                          |
| Modern client and calls  | `plugins/mcp/src/pod/modern.ts`, `connect-modern.ts`, `tools-of.ts`, `bridge-tool.ts`                            |
| Host wiring              | `apps/api/src/agent/config/mcp-control.ts`, `compose.ts`                                                         |
| Poller and its check     | `apps/api/src/agent/mcp-tasks/{check,poller,mcp-tasks.module}.ts`                                                |
| Stop procedure           | `apps/api/src/api/platform/sessions/sessions.router.ts`                                                          |

## Proof

- The pure decisions are table-tested in `packages/core/src/mcp/__tests__/task.spec.ts`.
- Claim, lease, fence, dedupe, stop, archive, release and the next-check time run against both the
  in-memory and the Postgres store (`packages/control/src/testing/conformance/conformance-mcp-tasks.ts`).
- One check is spec'd against a stubbed `tasks/get` in `apps/api/src/agent/mcp-tasks/__tests__/check.spec.ts`:
  a completed result, an `isError` result, a working cadence with an announced message, an unavailable
  token that keeps the task open and then polls with the fresh one, the unknown-task grace, and a
  removed server.
- The plugin is spec'd against a real `@modelcontextprotocol/server/ext/tasks` modern server
  (`plugins/mcp/src/pod/__tests__/modern-tasks.spec.ts`) and against a legacy server whose tool call
  request sequence is asserted byte for byte, with the single discover probe confined to the load
  (`plugins/mcp/src/pod/__tests__/legacy-sequence.spec.ts`).
- `apps/api/src/agent/__tests__/faults/handoff-mcp-task.fault.spec.ts` ends a task while no host holds
  the session: the drain case and the SIGKILL case both wake the thread exactly once.

## Out of scope

Client UI, `packages/sdk` (it does not declare the extension), `subscriptions/listen`, an
agent-facing stop tool, and answering `input_required`.
