# Plugins

A `Plugin` packages tools, hooks, prompt fragments or events. Pass the plugins you want to `createAgent`. You can use them independently. None requires an Atlas Cloud account.

## Ready-made plugins

Start with the job you want the agent to do. For example, a reviewer needs a way to read code, the project's rules and guidance about using evidence. It doesn't need a shell or write access.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { codingAgentPlugin, createAgent, instructionsPlugin } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const cwd = process.cwd()
const tools = Object.fromEntries(
  Object.entries(fileTools({ root: cwd })).filter(([name]) => name === 'read'),
)
const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  cwd,
  tools,
  plugins: [codingAgentPlugin(), instructionsPlugin({ root: cwd })],
})
```

Here `tools` grants `read`. The first plugin tells the model how to use it. The second loads project instructions. Some plugins add their own tools, so check what you grant before running an agent. See [tool approvals](./controls.md#decide-which-tools-can-run).

| To                                                | Add                   | Your application supplies                  |
| ------------------------------------------------- | --------------------- | ------------------------------------------ |
| [Guide a coding agent](./coding-agent.md)         | `codingAgentPlugin`   | The tools it may use                       |
| [Load repository instructions](./instructions.md) | `instructionsPlugin`  | A checkout or file adapter for `AGENTS.md` |
| [Discover and load skills](./skills.md)           | `skillsPlugin`        | Skill files and optional references        |
| [Delegate one task](./sub-agents.md)              | `subAgentsPlugin`     | A model and any tools the child needs      |
| [Connect MCP clients](./mcp.md)                   | `mcpPlugin`           | Server settings and credentials            |
| [Search or fetch web pages](./web.md)             | `webPlugin`           | A Jina key for search, optional for fetch  |
| [Receive external events](./subscriptions.md)     | `subscriptionsPlugin` | An adapter for each event source           |

`fileTools` and `bashTool` are [prebuilt tools](./tools.md#prebuilt-tools), not plugins. Pass them in `tools`. The SDK runs in your process. Neither a prompt nor a working directory isolates a shell.

## Use an adapter

An adapter connects an existing plugin to your application. Use one when the model already has the right tool or behavior but the data lives elsewhere.
- [Connect an event source](./subscription-adapter.md). Implement `SubscriptionAdapter` to authorize a target, send notices and release listeners when a watch ends. Pass several adapters to one subscriptions plugin to offer several providers.
- [Read a virtual workspace](./workspace-files.md). Implement `WorkspaceFiles` once and give the same reader to the instruction and skill plugins. Your reader enforces the workspace boundary.

Keep a connected MCP plugin and subscriptions plugin alive while the agent needs them. Call `close()` on each when your application is done, including on errors. See [MCP clients](./mcp.md) and [Subscriptions](./subscriptions.md) for their different lifecycles.

## defineSdkPlugin

When no built-in fits, `defineSdkPlugin` takes `SdkPluginArgs` and returns a plugin with unused slots filled in. For example, add a rule about when to save a note. Give the `PromptFragment` a stable `id`. Its `text` method receives a `PromptContext` with the provider identity and project directory.

```ts
import { PromptFragment, defineSdkPlugin, type PromptContext } from '@byatlas/agent-sdk'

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
})
```

Pass the plugin in `createAgent({ model, plugins: [notesPlugin] })`. `SaveNoteTool` is a `SchemaTool`. [Tools](./tools.md) shows how to build one. The complete implementation is in [the notes example](../examples/plugin.ts).

A fragment whose `text` is empty or only whitespace adds no system block, so a listing with nothing to say costs nothing.

`tools` and `hooks` are functions because the agent builds them once, at creation, from the context it passes: `ctx.sessionId` (the thread ID), `ctx.workspaceDirectory` and `ctx.append`. A plugin does not get a new context per turn.

### Arguments

| Argument  | Optional | Type                         | What it does                              |
| --------- | -------- | ---------------------------- | ----------------------------------------- |
| `name`    | No       | `string`                     | The plugin name.                          |
| `tools`   | Yes      | `(ctx) => ToolDefinition[]`  | The tools it adds.                        |
| `hooks`   | Yes      | `(ctx) => HookRegistrations` | Hooks, grouped by phase.                  |
| `prompts` | Yes      | `PromptFragment[]`           | Prompt text it adds before every step.    |
| `events`  | Yes      | `z.ZodType[]`                | The bodies of the event types it appends. |

## Declare an event

To keep a custom row, register its schema and append the body inside a tool. The [notes example](../examples/plugin.ts) records a note in a tool result. To write a separate `note.saved` event, declare the body and pass the plugin context into the tool:

```ts
const noteBody = z.object({ type: z.literal('note.saved'), text: z.string() })
const notesPlugin = defineSdkPlugin({
  name: 'notes',
  tools: (ctx) => [new SaveNoteTool(ctx)],
  events: [noteBody],
})
```

Inside the tool, call `await ctx.append([{ type: 'note.saved', text: input.text }])` and read the event with `await agent.history()` after the call. To read it after a restart, reopen the same store and register the same schema. `ctx.append` rejects an undeclared or invalid body with `SdkEventNotDeclaredError` before writing the batch. The custom row isn’t a live `on('event')` notification.

The published TypeScript declarations don’t expose `PluginEventBodies` for augmentation. A new Zod schema enables runtime validation but does not type `ctx.append` at compile time. In TypeScript, use a regular `tool-result` row for application data when you don’t need a separate event.

## Hooks

When you pass several plugins, the SDK collects their tools and prompts and sorts hooks by stage in each phase. The agent controls the time budget, tracing and error handling.

| Phase           | When it runs                                             | The SDK loop runs it |
| --------------- | -------------------------------------------------------- | -------------------- |
| `beforeTurn`    | At the start of the turn, before the first step.         | Yes                  |
| `beforeStep`    | Before each model step. Can change the assembled prompt. | Yes                  |
| `beforeTool`    | Before a tool call. Can block the call.                  | Yes                  |
| `afterTool`     | After a tool call, with its result.                      | Yes                  |
| `afterTurn`     | At the end of the turn.                                  | Yes                  |
| `beforeRequest` | Before the model request, on the provider prompt.        | No                   |
| `afterShell`    | When a background shell ends.                            | No                   |
| `onThreadOpen`  | When the thread becomes visible.                         | No                   |

The last three are composed into the hook chain but the in-process loop never calls them: the SDK has no background shells, thread switcher or provider-prompt stage. Use `overrides.onChunk` ([Advanced](./advanced.md#overrides)) to filter chunks.

A hook carries a `name`, an `order` and a `run` function. `order.stage` is an `EStage` value: `guard` runs first, then `policy`, then `observe`. `order.nudge` breaks ties inside a stage, low first, and the name breaks any remaining tie. The result depends on the phase:
- `beforeTurn`, `afterTurn`, `afterTool` and `afterShell` return a `HookOutcome`: `additionalContext` is appended to the thread as a `context-loaded` event named after the hook, `contextKey` overrides that event's key, and `drafts` append directly.
- `beforeStep` returns the `Assembled` prompt, so it can add or drop messages.
- `beforeTool` returns an allow with the input to run, or a deny with a reason. Any denial blocks the call, and the last allow sets the input.

The default hook budget is five seconds. `awaited: true` removes that timeout for the active phases **except `beforeTool`**. If a hook fails, Atlas uses the phase fallback. The SDK doesn’t automatically save a diagnostic event for the failure. Report errors inside your hook if you need to investigate them.

For `beforeTool`, throwing or returning `undefined` denies the call. Timing out leaves the current input unchanged and does **not** block the call. Don’t rely on a slow hook for mandatory authorization. Check permissions in the tool and use [toolApproval](./controls.md#decide-which-tools-can-run) for a human decision.

## Full plugins

`definePlugin` builds a plugin with every slot. The SDK runs only part of the pod slot: its `tools`, `hooks` and `prompts`. A pod’s `resources`, `commands`, `slash`, `childDeny`, `onDaemonEvent` and `onDaemonReady` never run, because the SDK has no resource host, daemon or host-spawned sub-agent.

The daemon and the control plane are absent, so these throw `SdkUnsupportedError`: `ctx.call`, `ctx.view`, `ctx.onDaemonEvent`, `control.exposePort`, `control.settingsVersions` and every `control.memory` method. A tool that reaches one of them fails with a tool error result, so the turn continues. The error names the member.

The SDK has no crew or workspace manager. Session creation and worktree operations can throw a plain `Error`. Sending a message or archiving a session can return a refusal. The classifier is off. `ctx.log` and `ctx.live` do nothing. `ctx.notify` queues a notice. `ctx.append`, `ctx.history` and `ctx.events` work on the thread.

## See a working example

- [Compose a coding agent](../examples/coding-agent.ts) with several built-ins and a tool policy.
- [Build a notes plugin](../examples/plugin.ts) with a tool and a prompt fragment.
- [Order hooks](../examples/plugin-hooks.ts) and inspect the context they add in `history()`.
