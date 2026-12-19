# Advanced

These options change the loop itself. Most callers do not need them.

## overrides

`overrides` replaces individual loop dependencies. Each value is assigned onto the dependency object
after the SDK builds it, so it replaces the field outright; pass only the keys you replace.

| Key                | Type               | What it is                                                         |
| ------------------ | ------------------ | ------------------------------------------------------------------ |
| `retry`            | `RetryDeps`        | The retry policy, clock, sleep and jitter between model attempts.  |
| `normalizeFailure` | `NormalizeFailure` | Turns a provider error into the normalized failure the loop reads. |
| `watchLoop`        | `LoopWatch`        | Judges whether the turn is stuck and returns a verdict.            |
| `applyLoopCut`     | `ApplyLoopCut`     | Truncates the thread to a sequence and writes the notice.          |
| `onChunk`          | `ChunkFilter`      | Returns each stream chunk to keep, or `null` to drop it.           |
| `spend`            | `TurnLedgerDeps`   | The turn ledger, with its clock and its telemetry.                 |
| `trace`            | `TracePort`        | The observability port the loop opens spans on.                    |
| `logPort`          | `LogPort`          | The structured log port.                                           |

```ts
const agent = createAgent({
  model,
  overrides: {
    onChunk: (chunk) => (chunk.type === 'reasoning-delta' ? null : chunk),
  },
})
```

The SDK sets none of `watchLoop`, `trace` or `logPort`, so a turn has no watchdog, no spans and no
log until you pass one. It does set `retry` and `spend`: `retry` supplies `now`, `jitter` and an
abort-aware `sleep`, and a field your `RetryDeps` leaves out falls back to the loop's own default.
`spend` is `{ ledger }` with the SDK's ledger, and the SDK reads that same ledger to fill
`TurnResult.spend`, so a ledger of your own leaves the result's `spend` empty.

`onChunk` replaces the filter: there is no composition, and no plugin hook sits behind it in this
process. One `onChunk` per agent.

### What it cannot replace

`overrides` is typed to eight fields of `TurnDeps`, not the whole type. These stay the SDK's:
`record`, `modelContext`, `model`, `ids`, `assembly`, `tools`, `dispatch`, `hooks`, `output`,
`uploads`, `mediaUrls`, `intake`, `expandContext`, `contextRelief`, `launchDirectory`,
`sleepPrevention`, `waitState`, `detachTool`, `failureDiagnostics`, `onceLedger`, `firstToken`,
`onLoopCut`, `onLoopWatch`, `onLoopWatchCut` and `onLoopStop`.

A tool, a hook or a prompt fragment is the supported way to change a turn. `overrides` is for the
loop dependency itself.

## contextRelief

The SDK compacts on its own. See [Compaction](./compaction.md) for the default, which you tune with
`compaction`. Pass `contextRelief` to replace it. A `ContextRelief` has `decide` and `relieve`.
`decide` reads the projected token count and the window and returns a choice: hold, nudge or rotate.
`relieve` applies the choice and reports that it rotated, nudged or held.

```ts
const agent = createAgent({ model, contextRelief })
```

`projected` is `null` while the count is unknown. Check it before comparing it with the window. Supply a [model port](./models.md#usage-cost-and-capabilities) with a known `contextWindow` for window-based decisions.

The SDK exports `ContextRelief` but not the decision and outcome enums its callbacks return. The snippet assumes you already have a compatible implementation. If you only need to shorten the input to the model, a [beforeStep hook](./plugins.md#hooks) can return a shorter `Assembled` prompt without rewriting the stored thread.

## cwd

`cwd` sets the working directory for the agent. Tools and `ToolRun.projectDirectory` see it. The
default is `process.cwd()`.

```ts
const agent = createAgent({ model, cwd: '/path/to/project' })
```

## What the SDK does not expose

The in-process SDK runs a loop over a thread, and nothing else. There is no daemon, so no background
shell, no service and no session state beyond the thread; there is no control plane, so no sessions,
worktrees, MCP registry, memory, artifacts or routines. A sub-agent exists only as the child of
`subAgentsPlugin` or of a tool you write. Ids are random, not shared with a host.

A shell command and file access still exist as tools: `bashTool` and `fileTools` from
`@byatlas/agent-sdk/tools` run in your process, on your machine. The [coding plugins](./plugins.md#ready-made-plugins)
add prompts, project instructions, skills, delegation and MCP connections, but no daemon either.
What the SDK lacks is the record around them, so `afterShell` never fires and a command that
outlives the turn is your problem.

Reaching for one of those from a plugin member throws `SdkUnsupportedError`, or returns an empty
stub, as [Plugins](./plugins.md#full-plugins) lists. Reach for a host, or for the API, when a turn
needs any of it.

---

Example: [`examples/plugin-hooks.ts`](../examples/plugin-hooks.ts) ·
Tool: [`examples/custom-tool.ts`](../examples/custom-tool.ts)
