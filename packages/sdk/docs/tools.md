# Tools

The model calls a tool by name and reads its result. Pass the tools in `createAgent({ tools })`.
Use the AI SDK `tool()` helper, or extend `SchemaTool` when you want full control.

## Write a tool with `tool()`

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => ({ city, celsius: 18 }),
})

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: { weather },
})
```

The record key is the name the model calls. The description and the input schema are what the
model sees.

`execute` receives the input and returns a result. A string result is the model text as is. Any
other value becomes JSON in the model text. A thrown error becomes a failed tool result whose
`message` is the reason the model reads.

## Ask before a tool runs

Set `needsApproval` on an AI SDK tool, or `toolApproval` on `createAgent`:

```ts
const agent = createAgent({
  model,
  tools: {
    edit: tool({
      description: 'Edit one file.',
      inputSchema: z.object({ path: z.string(), find: z.string() }),
      needsApproval: true,
      execute: async ({ path, find }) => applyEdit({ path, find }),
    }),
  },
})

const asked = await agent.send('Update the version.')
if (asked.status === 'paused') {
  const approved = await askHuman(asked)
  await agent.respondToApproval({ callId: asked.callId, approved })
}
```

```ts
createAgent({
  model,
  tools,
  toolApproval: { bash: 'user-approval', deploy: 'denied' },
})
```

`toolApproval` takes `approved`, `denied` or `user-approval` per tool, or a callback that returns
one of them from `{ name, input, callId }`. `user-approval` returns `paused` until you
answer. An explicit `toolApproval` decision wins over the tool's own `needsApproval`, and a tool
with neither configured runs without asking. See [Events](./events.md#the-approval-lifecycle) for
the record of an approval.

## Effects and repeating a call

The SDK adapts every AI SDK tool with the conservative effect `EToolEffect.Destructive` and the
path claim `TOUCHES_PATHS_IT_CANNOT_NAME`, because it cannot see what the tool does. Extend
`SchemaTool` to declare a narrower effect. Only declare `Read` for a tool that is safe to rerun. Recovery may repeat a dispatched read if its result is missing. For a dispatched `Write` or `Destructive` call with no result, it records an interruption instead.

The SDK reuses recorded results. It passes a per-call idempotency key to `execute` as `toolCallId`. If the model asks for the same write again, that new call has a different key. Use a stable identifier for the underlying action at the destination, or check the outcome before approving another write. See [Durable agents](./durable.md).

## Prebuilt tools

`@byatlas/agent-sdk/tools` ships plain AI SDK tools you can pass as is. They use Node built-ins and
run in your process; there is no daemon.
- `fileTools({ root })` returns `read`, `grep`, `glob`, `write` and `edit`. Every path is resolved
  inside `root`; an absolute path, a `..` escape or a symlink that leaves the root is refused.
  `read` numbers the lines with `offset` and `limit`. `edit` replaces one exact, unique string.
- `bashTool({ cwd, timeoutMs?, env? })` returns `bash`. It runs `bash -lc` in `cwd`, returns the exit
  code and the tail of stdout and stderr, and kills the process group when the turn aborts.

```ts
import { bashTool, fileTools } from '@byatlas/agent-sdk/tools'

const tools = {
  ...fileTools({ root: process.cwd() }),
  ...bashTool({ cwd: process.cwd(), timeoutMs: 30_000 }),
}
```

## Full control with `SchemaTool`

Extend `SchemaTool` when you need to set the effect, the path claim, or the exact model text.

```ts
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const countSchema = z.object({ text: z.string() }).strict()

class CountTool extends SchemaTool<typeof countSchema> {
  readonly name = 'count'
  readonly description = 'Count the words in a text.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = countSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof countSchema>): Promise<ToolOutcome> {
    const words = args.input.text.trim().split(/\s+/).length
    return { ok: true, output: { words }, modelText: `${words} words` }
  }
}

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: [new CountTool()],
})
```

Pass an array of `ToolDefinition` instances for this form. The name and the description are what
the model sees.

## Tool members

| Member        | Kind             | Use it for                                                      |
| ------------- | ---------------- | --------------------------------------------------------------- |
| `name`        | `string`         | The name the model calls.                                       |
| `description` | `string`         | What the tool does. The model reads it.                         |
| `effect`      | `EToolEffect`    | `Read`, `Write` or `Destructive`. States what the tool changes. |
| `inputSchema` | zod schema       | The input the model must produce.                               |
| `pathFields`  | `PathFieldClaim` | `TAKES_NO_PATHS` for a tool that touches no files.              |
| `run`         | method           | Runs the call. Receives `ToolRun` and returns `ToolOutcome`.    |

`TAKES_NO_PATHS` marks a tool that reads and writes no files. A tool that touches files declares
the path fields instead, so the host can apply policy.

## ToolOutcome

Return one of these shapes from `run`.

| Shape                             | Result                                               |
| --------------------------------- | ---------------------------------------------------- |
| `{ ok: true, output, modelText }` | Success. `modelText` is what the model reads.        |
| `{ ok: false, reason }`           | Failure. `reason` is the error text the model reads. |

`output` is the value in the stored `tool-result` event. `modelText` is the text that goes back to
the model, so you can send a short summary and keep the full value in `output`.

## Deferred tools

A deferred tool stays hidden from the model until the model calls `tool_search`. Set
`deferred = true` and the SDK lists it after a search.

```ts
class HiddenTool extends SchemaTool<typeof emptySchema> {
  readonly deferred = true as const
  // ...
}
```

`TOOL_SEARCH_NAME` is the name the model calls (`tool_search`). The SDK adds the search tool when
at least one tool is deferred. The discovered tool is callable on the next step.

## Abort

`ToolRun.signal` aborts when the turn is interrupted. Pass it to your work, or check it before a
slow step. An AI SDK tool receives the same signal as `abortSignal`. The result that reaches the
model is discarded after an interrupt.

---

Example: [`examples/custom-tool.ts`](../examples/custom-tool.ts) · Prebuilt:
[`examples/prebuilt-tools.ts`](../examples/prebuilt-tools.ts)
