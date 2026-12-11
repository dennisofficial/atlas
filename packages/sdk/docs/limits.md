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
