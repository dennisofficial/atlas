# Advanced

These options change the loop itself. Most callers do not need them.

## overrides

`overrides` replaces individual loop dependencies. Each value is spread into the runner last, so it
wins over the SDK default. Pass only the keys you replace.

| Key                | What it is                                                         |
| ------------------ | ------------------------------------------------------------------ |
| `retry`            | The retry policy for a failed model call.                          |
| `normalizeFailure` | Turns a provider error into the normalized failure the loop reads. |
| `watchLoop`        | The loop watchdog that guards against a stuck loop.                |
| `applyLoopCut`     | Applies a loop cut to the live loop.                               |
| `onChunk`          | Filters or replaces each stream chunk.                             |
| `spend`            | The turn spend ledger.                                             |
| `trace`            | The observability trace port.                                      |
| `logPort`          | The structured log port.                                           |

```ts
const agent = createAgent({
  model,
  overrides: {
    onChunk: (chunk) => (chunk.type === 'text-delta' ? chunk : null),
  },
})
```

## contextRelief

The SDK does no compaction on its own. Pass `contextRelief` to supply it. A `ContextRelief` has
`decide` and `relieve`. `decide` reads the projected token count against the window and returns a
choice. `relieve` applies the choice and returns a `EReliefOutcome` value (`rotated`, `nudged` or
`held`).

```ts
const agent = createAgent({ model, contextRelief })
```

## cwd

`cwd` sets the working directory for the agent. Tools and `ToolRun.projectDirectory` see it. The
default is `process.cwd()`.

```ts
const agent = createAgent({ model, cwd: '/path/to/project' })
```

---

Example: [`examples/custom-tool.ts`](../examples/custom-tool.ts)
