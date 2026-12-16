# Plugins

A plugin adds tools, hooks, prompt fragments and event types as one unit. Use `defineSdkPlugin`
for the in-process SDK. It fills the unused plugin slots, so you write only what you add.

## defineSdkPlugin

```ts
import { EStage, PromptFragment, defineSdkPlugin, type PromptContext } from '@byatlas/agent-sdk'

class NotesPrompt extends PromptFragment {
  readonly id = 'notes'

  text(_ctx: PromptContext): string {
    return 'When the operator asks to save a note, call save_note with the note text.'
  }
}

const notesPlugin = defineSdkPlugin({
  name: 'notes',
  tools: () => [new SaveNoteTool()],
  prompts: [new NotesPrompt()],
  hooks: () => ({
    beforeTurn: [
      {
        name: 'notes.greet',
        order: { stage: EStage.Observe, nudge: 0 },
        run: async () => ({
          additionalContext: 'Greet the operator before saving the first note.',
        }),
      },
    ],
  }),
})
```

Pass the plugin in `createAgent({ plugins: [notesPlugin] })`. The full runnable version is
[`examples/plugin.ts`](../examples/plugin.ts).

### Arguments

| Argument  | Optional | Use it for                                                 |
| --------- | -------- | ---------------------------------------------------------- |
| `name`    | No       | The plugin name.                                           |
| `tools`   | Yes      | A function `(ctx) => ToolDefinition[]`. The tools it adds. |
| `hooks`   | Yes      | `(ctx) => HookRegistrations` lists hooks by phase.         |
| `prompts` | Yes      | `PromptFragment` instances. Prompt text it adds.           |
| `events`  | Yes      | Zod bodies of the event types it appends.                  |

## Declare an event

A plugin that appends its own event type declares the body in `events` and calls `ctx.append`. An
event type that no plugin declares is rejected with `SdkEventNotDeclaredError`.

```ts
await ctx.append([{ type: 'note.saved', text: 'buy milk' }])
```

The stored event shows in `history()` and survives a restart with a `fileStore`.

## Hooks

A plugin registers hooks by phase. The agent controls the time budget, tracing and error handling. The table names each phase and when it runs.

| Phase           | When it runs                                             |
| --------------- | -------------------------------------------------------- |
| `beforeTurn`    | At the start of the turn, before the first step.         |
| `beforeStep`    | Before each model step. Can change the assembled prompt. |
| `beforeRequest` | Before the model request, on the provider prompt.        |
| `beforeTool`    | Before a tool call. Can block the call.                  |
| `afterTool`     | After a tool call, with its result.                      |
| `afterShell`    | When a background shell ends.                            |
| `onChunk`       | On each stream chunk. Can drop or change a chunk.        |
| `afterTurn`     | At the end of the turn.                                  |
| `onThreadOpen`  | When a thread becomes the visible thread.                |

A hook carries a `name`, an `order` and a `run` function. `order.stage` is an `EStage` value
(`guard`, `policy`, `observe`), and `order.nudge` breaks ties inside a stage.

## webPlugin

`webPlugin` is a ready plugin with the `web_search` and `web_fetch` tools. Pass a Jina key to improve
fetching on pages that need JavaScript.

```ts
import { createAgent, webPlugin } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  plugins: [webPlugin({ jinaKey: () => process.env.JINA_API_KEY })],
})
```

## Full plugins

`definePlugin` builds a plugin with every slot. The SDK runs only the pod slot: its `tools`, `hooks`
and `prompts`. A plugin member that reaches for the daemon or the control plane (`ctx.call`,
`ctx.view`, `control`, `messages`, `classifier`, `sessions`, `worktrees`, `analytics`, `resources`,
`onDaemonEvent`) throws `SdkUnsupportedError`. The error becomes a tool error result, so the turn
continues.

---

Example: [`examples/plugin.ts`](../examples/plugin.ts)
