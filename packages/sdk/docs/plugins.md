# Plugins

A plugin adds tools, hooks, prompt fragments and event types as one unit. Use `defineSdkPlugin`
for the in-process SDK. It accepts `SdkPluginArgs` and returns a `Plugin` with the unused slots filled in.

Every plugin you pass is composed with the others: their tools and prompts are collected, and their
hooks are merged phase by phase and then sorted by stage.

## defineSdkPlugin

Subclass `PromptFragment` to supply instructions. Its `text` method receives a `PromptContext` with the provider identity and project directory. Give the fragment a stable `id`.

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
        name: 'notes.rules',
        order: { stage: EStage.Guard, nudge: 0 },
        run: async () => ({ additionalContext: 'A note is one line of plain text.' }),
      },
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

Pass the plugin in `createAgent({ model, plugins: [notesPlugin] })`. `SaveNoteTool` is a `SchemaTool`, and
[Tools](./tools.md) shows one. The full runnable version is
[`examples/plugin.ts`](../examples/plugin.ts); ordering, a closing hook and `webPlugin` are in
[`examples/plugin-hooks.ts`](../examples/plugin-hooks.ts).

`tools` and `hooks` are functions because the agent builds them once, at creation, from the context
it passes: `ctx.sessionId` (the thread ID), `ctx.workspaceDirectory` and `ctx.append`. A plugin does not get a new
context per turn.

### Arguments

| Argument  | Optional | Type                         | Use it for                                |
| --------- | -------- | ---------------------------- | ----------------------------------------- |
| `name`    | No       | `string`                     | The plugin name.                          |
| `tools`   | Yes      | `(ctx) => ToolDefinition[]`  | The tools it adds.                        |
| `hooks`   | Yes      | `(ctx) => HookRegistrations` | Hooks, grouped by phase.                  |
| `prompts` | Yes      | `PromptFragment[]`           | Prompt text it adds before every step.    |
| `events`  | Yes      | `z.ZodType[]`                | The bodies of the event types it appends. |

## Declare an event

To keep a custom row, register its schema in `events` and append the body inside a tool. The [notes example](../examples/plugin.ts) registers a schema and records the note in a tool result. To also write a separate `note.saved` event, use the following JavaScript variant with the same `noteSchema` and imports:

```js
const noteBody = z.object({ type: z.literal('note.saved'), text: z.string() })
const notesPlugin = defineSdkPlugin({
  name: 'notes',
  events: [noteBody],
  tools: (ctx) => {
    class SaveNote extends SchemaTool {
      name = 'save_note'
      description = 'Save a note to this thread.'
      effect = EToolEffect.Write
      inputSchema = noteSchema
      pathFields = TAKES_NO_PATHS

      async run({ input }) {
        await ctx.append([{ type: 'note.saved', text: input.text }])
        return { ok: true, output: null, modelText: 'Note saved.' }
      }
    }
    return [new SaveNote()]
  },
})
```

Read the event with `await agent.history()` after the call. To read it after a restart, reopen the same store and register the same schema. `ctx.append` rejects an undeclared or invalid body with `SdkEventNotDeclaredError` before writing the batch. The custom row isn’t a live `on('event')` notification.

The published TypeScript declarations don’t expose `PluginEventBodies` for augmentation. Declaring a new Zod schema enables runtime validation but does not add its type to `ctx.append` at compile time. In TypeScript, use the regular `tool-result` row for application data when you don’t need a separate event.

## Hooks

A plugin registers hooks by phase. The agent controls the time budget, tracing and error handling.

| Phase           | When it runs                                             | The SDK loop runs it |
| --------------- | -------------------------------------------------------- | -------------------- |
| `beforeTurn`    | At the start of the turn, before the first step.         | Yes                  |
| `beforeStep`    | Before each model step. Can change the assembled prompt. | Yes                  |
| `beforeTool`    | Before a tool call. Can block the call.                  | Yes                  |
| `afterTool`     | After a tool call, with its result.                      | Yes                  |
| `afterTurn`     | At the end of the turn.                                  | Yes                  |
| `beforeRequest` | Before the model request, on the provider prompt.        | No                   |
| `afterShell`    | When a background shell ends.                            | No                   |
| `onChunk`       | On each stream chunk. Can drop or change a chunk.        | No                   |
| `onThreadOpen`  | When a thread becomes the visible thread.                | No                   |

The last four are composed into the hook chain like the rest, but the in-process loop never calls
them: the SDK has no background shells, no thread switcher and no provider-prompt stage. Use
`overrides.onChunk` ([Advanced](./advanced.md#overrides)) to filter chunks.

A hook carries a `name`, an `order` and a `run` function. `order.stage` is an `EStage` value:
`guard` runs first, then `policy`, then `observe`. `order.nudge` breaks ties inside a stage, low
first, and the name breaks a remaining tie, so the order does not depend on the order you wrote.

A hook returns what the phase expects:
- `beforeTurn`, `afterTurn`, `afterTool`, `afterShell` and `onThreadOpen` return a `HookOutcome`:
  `additionalContext` is appended to the thread as a `context-loaded` event named after the hook,
  `contextKey` overrides that event's key, and `drafts` append directly.
- `beforeStep` returns the `Assembled` prompt, so it can add or drop messages.
- `beforeRequest` returns the `ProviderPrompt`.
- `beforeTool` returns an allow with the input to run, or a deny with a reason. Any denial blocks
  the call, and the last allow sets the input.
- `onChunk` returns the chunk to keep, or `null` to drop it.

The default hook budget is five seconds. `awaited: true` removes that timeout for the active phases **except `beforeTool`**. If a hook fails, Atlas uses the phase fallback. The SDK doesn’t automatically save a diagnostic event for the failure. Report errors inside your hook if you need to investigate them.

For `beforeTool`, throwing or returning `undefined` denies the call. Timing out leaves the current input unchanged and does **not** block the call. Don’t rely on a slow hook for mandatory authorization. Check permissions in the tool and use [toolApproval](./controls.md#decide-which-tools-can-run) for a human decision.

To see a hook work, run [`examples/plugin-hooks.ts`](../examples/plugin-hooks.ts). It registers a
guard hook and an observe hook for `beforeTurn`, a closing hook for `afterTurn`, then prints the
`context-loaded` events from `history()`, which is where a hook's `additionalContext` lands.

## webPlugin

`webPlugin` is a ready plugin: the `web_search` and `web_fetch` tools plus a browser prompt
fragment. `jinaKey` is read once, when the agent is created.

```ts
import { createAgent, webPlugin } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  plugins: [webPlugin({ jinaKey: () => process.env.JINA_API_KEY })],
})
```

What the key buys: `web_search` only works with one, through Jina's search endpoint, and `web_fetch`
reads through Jina's reader, which renders JavaScript pages, reads PDFs by page and honours
`selector`, `remove`, `waitFor`, `render` and `page`.

Without a key, `web_search` fails with a message saying the host has none, and `web_fetch` reads the
page over plain HTTP. That path returns the body and the `pattern` match, but it cannot run
JavaScript, and `selector`, `remove`, `waitFor`, `render` and `page` are ignored: the result says so.
Results are capped at 120,000 characters. The cache lasts 15 minutes. Direct HTTP reads have a 25 MiB limit and allow up to ten redirects. Jina uses a 30-second default, or 90 seconds with `render: true`. The client allows another 15 seconds before aborting the Jina request. If Jina is unavailable, the tool can fall back to a direct read. These timeouts are not an overall deadline for the turn.

## Full plugins

`definePlugin` builds a plugin with every slot. The SDK runs only part of the pod slot: its `tools`,
`hooks` and `prompts`. A pod’s `resources`, `commands`, `slash`, `childDeny`, `onDaemonEvent` and
`onDaemonReady` never run, because the SDK has no resource host, daemon or sub-agent to give them.

The daemon and the control plane are absent, so these throw `SdkUnsupportedError`: `ctx.call`,
`ctx.view`, `ctx.onDaemonEvent`, `control.exposePort`, `control.settingsVersions` and every
`control.memory` method. A tool that reaches one of them fails with a tool error result, so the turn
continues; the error names the member.

The SDK has no crew or workspace manager. Session creation and worktree operations can throw a plain `Error`; sending a message or archiving a session can return a refusal. The classifier is off. `ctx.log` and `ctx.live` do nothing. `ctx.notify` queues a notice, and `ctx.append`, `ctx.history` and `ctx.events` work on the thread.

---

Example: [`examples/plugin.ts`](../examples/plugin.ts) ·
Hooks: [`examples/plugin-hooks.ts`](../examples/plugin-hooks.ts)
