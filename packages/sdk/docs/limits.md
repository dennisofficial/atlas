# Limits

These are the known limits of the in-process SDK.
- No built-in compaction. Pass `contextRelief` to supply one. See [Advanced](./advanced.md#contextrelief).
- No built-in sub-agents. Build one as a tool. See [Sub-agents](./sub-agents.md).
- Plugins run only their pod slot. A member that needs the daemon or the control plane (`call`,
  `control`, `messages`, `classifier`, `sessions`, `worktrees`, `analytics`, `resources`, `view`,
  `onDaemonEvent`) throws `SdkUnsupportedError`.
- Rewound `tool_search` results are not excluded from tool selection.
- `interrupt()` drops steers that it did not take in. Their `send` resolves with the interrupted
  outcome, and they do not replay on a later turn.

## Durability and scheduling

- A store is the thread log and nothing more. It has no durable inbox and no writer fencing, so do
  not run two writers on one file. A SQL [durable runtime](./durable.md) adds both.
- No backend schedules work. `enqueue` writes the inbox and returns a receipt; your application
  starts the worker that calls `resume()`.
- One worker owns a thread at a time through the runtime lease. A second worker gets
  `RuntimeBusyError`, and a worker that cannot renew aborts without committing.
- No backend promises exactly-once external effects. A write can land before a crash and a new
  model call can repeat it, so make the write idempotent in your application.
