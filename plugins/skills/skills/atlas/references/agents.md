# Sub-agents, teammates and sessions

Choose based on what the main thread needs to keep. A broad search can return a few lines of evidence instead of thousands of lines of output. A direct lookup rarely needs a handoff.

| Tool | Use it for | What comes back |
| --- | --- | --- |
| `agent_spawn` | A bounded task in this session's pod | The final answer arrives automatically. |
| `spawn_teammate` | An independent workstream in a nested session | Ask the teammate to report back with `send_message`. |
| `spawn_session` | A separate top-level session for the operator | Give an optional `brief`. Ask for a report if needed. |

## Sub-agents

Give `agent_spawn` an `agentType`, a short `intent` and a self-contained `brief`. The sub-agent does not inherit the conversation. State the goal, relevant facts, scope, verification and expected result. For a search, specify the breadth and ask for a conclusion with evidence. Avoid leading the search toward an unverified diagnosis.

Sub-agents share the session's pod and `$ATLAS_CONTEXT_DIR`. Use that folder for material worth sharing or keeping across compaction. A short brief may be enough. Separate the files that parallel builders edit. The parent checks the combined result.

A `worktree` name creates a checkout from the fetched default branch. A registered worktree path adopts it. A separate checkout does not grant permission to publish. If the brief delegates publication, include the exact local checks and ask for the PR URL.

Spawn independent sub-agents in one response to group their completion notices. The last completion wakes the parent with the group results. A failure or operator stop wakes it immediately without closing the group. A teammate never joins a group. Do not poll. Use `send_message` when new information changes the task.

## Separate sessions

A teammate and a top-level session each have their own pod, clone and context folder. A path alone does not transfer a file. Pass `files` from `$ATLAS_CONTEXT_DIR` on spawn to copy them once. Use `send_message` with `files` for later transfers.

The operator owns each session. To coordinate, ask the teammate to send a result or blocker to `parent`. A message wakes the recipient. Send a change that affects another teammate directly to its session id. Keep routine progress in the session that owns the work.

Use `list_teammates` for a status check. Going idle does not send a notice. Archive a teammate with `archive_session` after its work is merged and verified. Archive a probe session once its result is recorded. Only archive sessions you spawned.
