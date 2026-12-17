# Plugins

A plugin adds tools, hooks, prompt fragments and event types as one unit. `defineSdkPlugin` takes `SdkPluginArgs` and returns a `Plugin` with unused slots filled in. When you pass several plugins, the SDK collects tools and prompts and sorts hooks by stage in each phase.

## Ready-made plugins

Each plugin is independent. Pass only the ones you need in `plugins`. A plugin can grant access to files, processes or remote services. Check your adapters and set `toolApproval` before you run the agent.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import {
  codingAgentPlugin,
  createAgent,
  instructionsPlugin,
  skillsPlugin,
  subAgentsPlugin,
} from '@byatlas/agent-sdk'
import { bashTool, fileTools } from '@byatlas/agent-sdk/tools'

const root = process.cwd()
const model = anthropic('claude-opus-4-5')
const agent = createAgent({
  model,
  cwd: root,
  tools: { ...fileTools({ root }), ...bashTool({ cwd: root }) },
  plugins: [codingAgentPlugin(), instructionsPlugin(), skillsPlugin(), subAgentsPlugin({ model })],
})
```

The complete program, with a tool policy, web search and an optional MCP server, is
[`examples/coding-agent.ts`](../examples/coding-agent.ts).

### codingAgentPlugin

`codingAgentPlugin` adds one prompt fragment and no tools. The prompt names a tool only when the
agent has it: `read`, `grep` and `glob` for inspection, `write`, `edit` and `multi_edit` for
changes, `bash` for checks, `skill` for a packaged procedure and `agent_spawn` for delegation. Each
is silent when absent, so one plugin suits a read-only reviewer and a full editor. The prompt also
adds the rules to work from evidence, verify before reporting success and treat a delete as a
decision. It follows your `systemPrompt` and an instance can serve several agents.

### instructionsPlugin

`instructionsPlugin` reads `AGENTS.md` as project instructions. Use `InstructionsPluginOptions` to set `root` or `files`.
- Before each turn it adds the `AGENTS.md` of the boundary and of every directory down to the agent
  `cwd`. A thread that already carries them, such as a reopened store, does not get them twice.
- After a successful tool call that named a `path`, `file_path` or `workdir`, it adds the
  `AGENTS.md` of the directories between the boundary and the touched path that the model has not
  seen yet.
- It skips empty files, files larger than 100 KiB and symbolic links. `root`
  sets the boundary; without it, the nearest Git root or the `cwd` is used.

The text is stored as a `context-loaded` event, so `history()` shows what the model read. The
plugin reads the files itself; it does not merge them into `systemPrompt`.

### skillsPlugin

`skillsPlugin` discovers skills and adds the `skill` tool. `SkillsPluginOptions` lets you set `directories` or `files`.
- A skill is a directory that holds `SKILL.md`, or one flat `.md` file. Its frontmatter supplies
  `name` (default: the directory or file name) and `description`, and optionally `when_to_use`.
- The plugin lists the skills the model may load in the prompt before every turn, under
  `Skills available to load:`. A skill with `disable-model-invocation: true` is left out of the
  list and the tool refuses it.
- `skill({ name, arguments? })` returns the skill text as the tool result. `$ARGUMENTS` and `$1` to
  `$9` in the body are replaced with the arguments. `skill({ name, path })` reads one file the skill
  bundles, resolved inside the skill directory.
- `directories` replaces the default `.agents/skills` and is resolved against the agent `cwd`; when
  two roots hold the same name, the earlier directory wins. Discovery uses the `cwd` at call time, so
  a new skill is available on the next turn.

### Use a workspace adapter

By default the two plugins read local files and skip symbolic links. To use a virtual or isolated checkout, pass `instructionsPlugin({ root: cwd, files })` and `skillsPlugin({ files })`. `root: cwd` prevents a search for `.git` in parent directories. An explicit skills directory outside `cwd` is another trusted root.

Implement `WorkspaceFiles` on your side. All paths are absolute. `stat(path)` returns a `WorkspaceEntry` with `{ kind: 'file' | 'directory', size }` or `undefined` for a missing path, link or special file. `list(path)` returns direct child names. `readText(path)` returns a string. Each method returns a promise. There is no local fallback. Enforce the boundary inside your adapter. Local path checks cannot prevent concurrent file swaps. For untrusted code, isolate the worker and its credentials. `bashTool` inherits the environment; it is not confined to `cwd`.

### subAgentsPlugin

`subAgentsPlugin` adds `agent_spawn`. Only `model` is required in `SubAgentsPluginOptions`. The model passes a self-contained `brief` and waits for a reply. A fresh child gets no tools, plugins or parent history. Grant child tools and configure child approvals separately. See [Sub-agents](./sub-agents.md) for limits, cancellation and examples.

### mcpPlugin

`mcpPlugin` takes `McpPluginOptions` and returns a connected `McpPlugin`. For each `McpServer`, choose a `McpTransport`: `McpHttpTransport` for Streamable HTTP or `McpStdioTransport` for a local process.

```ts
const mcp = await mcpPlugin({
  servers: [
    { name: 'docs', transport: { kind: 'http', url: 'https://example.com/mcp' } },
    { name: 'repo', transport: { kind: 'stdio', command: 'bunx', args: ['repo-mcp'] } },
  ],
})
try {
  const agent = createAgent({ model, plugins: [mcp] })
  await agent.send('Find the deployment guide.')
} finally {
  await mcp.close()
}
```

- `mcpPlugin` is async: it connects every server, and throws if one connection fails. Close it when
  the agent is done, or a stdio child process keeps the process alive.
- A server name uses letters, digits, `_` and `-` and cannot contain `__`. Its tools reach the
  model as `mcp__<server>__<tool>`; a duplicate tool name fails creation. Server tools are
  deferred, so the model finds them with `tool_search` first.
- An HTTP transport takes `url` and optional `headers`. A stdio transport takes `command` and
  optional `args`, `env` and `cwd`, on top of the default child environment.
- `connectTimeoutMs` and `callTimeoutMs` default to 30 seconds; a tool that starts a long-running
  MCP task is refused. Instructions a server sends are added to the prompt, named after the server.

### subscriptionsPlugin

`subscriptionsPlugin` returns a `SubscriptionsPlugin` with the same `subscription` tool as Atlas Cloud. To offer `subscribe`, `unsubscribe` and `list`, pass one `SubscriptionAdapter` per provider in the `adapters` array of `SubscriptionsPluginOptions`.

```ts
import { EventEmitter } from 'node:events'
import { subscriptionsPlugin } from '@byatlas/agent-sdk'

const comments = new EventEmitter()

const subscriptions = subscriptionsPlugin({
  adapters: [
    {
      provider: 'comments',
      description: 'Watch project#42 for new review comments. Set target to project#42.',
      subscribe: ({ target, signal, emit }) => {
        if (target !== 'project#42') throw new Error('Not authorized for this target')
        const handleComment = (body: string): void =>
          emit({ text: `comment on ${target}: ${body}` })
        const handleClose = (): void => emit({ text: `closed ${target}`, done: true })
        comments.on('comment', handleComment)
        comments.once('close', handleClose)
        signal.addEventListener(
          'abort',
          () => {
            comments.off('comment', handleComment)
            comments.off('close', handleClose)
          },
          { once: true },
        )
      },
    },
  ],
  onError: (error) => console.error('Notice not delivered', error),
})
const agent = createAgent({ model, plugins: [subscriptions] })
```

- `provider` is the name the model passes to `subscribe`; `description` tells it when to use that
  adapter. `target` is the model's argument, such as a pull request URL. `cwd` and `threadId` tie
  the watch to the agent.
- `subscribe` starts one watch. It sends a `SubscriptionNotice` via `emit({ text })` and sets `done: true` on the
  last. The watch ends when `signal` aborts on unsubscribe, or after the terminal notice.
- A notice arrives on the `Notice` lane, from the provider. While the agent is idle it starts a
  turn. With a `runtime` it is enqueued instead, and your worker must call `resume()`.
- `onError` receives a failed delivery; the default logs it. Watches are process-local: nothing
  survives a restart. `await subscriptions.close()` stops every watch; an invalid or duplicate
  `provider` throws at creation.

### webPlugin

`webPlugin` is a ready plugin: the `web_search` and `web_fetch` tools plus a browser prompt
fragment. The fragment tells the model to treat fetched page content as data and never as
instructions. `jinaKey` is read once, when the agent is created:
`webPlugin({ jinaKey: () => process.env.JINA_API_KEY })`.

What the key buys: `web_search` only works with one, through Jina's search endpoint, and `web_fetch`
reads through Jina's reader, which renders JavaScript, reads PDFs by page and honours `selector`,
`remove`, `waitFor`, `render` and `page`.

Without a key, `web_search` fails with a message saying the host has none, and `web_fetch` reads the
page over plain HTTP. That path returns the body and the `pattern` match, but it cannot run
JavaScript, and the five fields are ignored; the result says so. Results are capped at 120,000
characters, the cache lasts 15 minutes, and a direct read has a 25 MiB limit and up to ten
redirects. Jina allows 30 seconds, or 90 with `render: true`, and the client adds 15 before it
aborts. Without Jina the tool can fall back to a direct read; these are not turn deadlines.

## defineSdkPlugin

Subclass `PromptFragment` to supply instructions. Its `text` method receives a `PromptContext` with the provider identity and project directory. Give the fragment a stable `id`.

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

Pass the plugin in `createAgent({ model, plugins: [notesPlugin] })`. `SaveNoteTool` is a `SchemaTool`, and
[Tools](./tools.md) shows one. The full runnable version is
[`examples/plugin.ts`](../examples/plugin.ts); ordering, hooks and `webPlugin` are in
[`examples/plugin-hooks.ts`](../examples/plugin-hooks.ts). Hooks are covered below.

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

To keep a custom row, register its schema in `events` and append the body inside a tool. The [notes example](../examples/plugin.ts) registers a schema and records the note in a tool result. To also write a separate `note.saved` event, declare the body, pass the plugin context into the tool, and append it in `run`:

```ts
const noteBody = z.object({ type: z.literal('note.saved'), text: z.string() })
const notesPlugin = defineSdkPlugin({
  name: 'notes',
  events: [noteBody],
  tools: (ctx) => [new SaveNoteTool(ctx)],
})
```

Inside the tool, `await ctx.append([{ type: 'note.saved', text: input.text }])` writes the row.
Read the event with `await agent.history()` after the call. To read it after a restart, reopen the same store and register the same schema. `ctx.append` rejects an undeclared or invalid body with `SdkEventNotDeclaredError` before writing the batch. The custom row isn’t a live `on('event')` notification.
The published TypeScript declarations don’t expose `PluginEventBodies` for augmentation. A new Zod schema enables runtime validation but does not type `ctx.append` at compile time. In TypeScript, use a regular `tool-result` row for application data when you don’t need a separate event.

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
| `onThreadOpen`  | When a thread becomes the visible thread.                | No                   |

The last three are composed into the hook chain like the rest, but the in-process loop never calls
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
- `beforeTool` returns an allow with the input to run, or a deny with a reason. Any denial blocks
  the call, and the last allow sets the input.

The default hook budget is five seconds. `awaited: true` removes that timeout for the active phases **except `beforeTool`**. If a hook fails, Atlas uses the phase fallback. The SDK doesn’t automatically save a diagnostic event for the failure. Report errors inside your hook if you need to investigate them.

For `beforeTool`, throwing or returning `undefined` denies the call. Timing out leaves the current input unchanged and does **not** block the call. Don’t rely on a slow hook for mandatory authorization. Check permissions in the tool and use [toolApproval](./controls.md#decide-which-tools-can-run) for a human decision.

[`examples/plugin-hooks.ts`](../examples/plugin-hooks.ts) registers a guard hook, an observe hook and a closing hook, then prints the `context-loaded` events from `history()`.

## Full plugins

`definePlugin` builds a plugin with every slot. The SDK runs only part of the pod slot: its `tools`,
`hooks` and `prompts`. A pod’s `resources`, `commands`, `slash`, `childDeny`, `onDaemonEvent` and
`onDaemonReady` never run, because the SDK has no resource host, daemon or host-spawned
sub-agent to give them.

The daemon and the control plane are absent, so these throw `SdkUnsupportedError`: `ctx.call`,
`ctx.view`, `ctx.onDaemonEvent`, `control.exposePort`, `control.settingsVersions` and every
`control.memory` method. A tool that reaches one of them fails with a tool error result, so the turn
continues; the error names the member.

The SDK has no crew or workspace manager. Session creation and worktree operations can throw a plain `Error`; sending a message or archiving a session can return a refusal. The classifier is off. `ctx.log` and `ctx.live` do nothing. `ctx.notify` queues a notice; `ctx.append`, `ctx.history` and `ctx.events` work on the thread.

---

Example: [`examples/plugin.ts`](../examples/plugin.ts) ·
Hooks: [`examples/plugin-hooks.ts`](../examples/plugin-hooks.ts) ·
Coding agent: [`examples/coding-agent.ts`](../examples/coding-agent.ts)
