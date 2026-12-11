# Tools

A tool is a class that extends `SchemaTool`. It declares a zod input schema and a `run` method.
The model calls it by name, and its result returns to the model.

## Write a tool

```ts
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const weatherSchema = z.object({ city: z.string() }).strict()

class WeatherTool extends SchemaTool<typeof weatherSchema> {
  readonly name = 'weather'
  readonly description = 'Return the current weather for a city.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = weatherSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof weatherSchema>): Promise<ToolOutcome> {
    return {
      ok: true,
      output: { city: args.input.city, celsius: 18 },
      modelText: `18 C in ${args.input.city}`,
    }
  }
}

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: [new WeatherTool()],
})
```

Pass the tools in `createAgent({ tools })`. The name and the description are what the model sees.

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
slow step. The result that reaches the model is discarded after an interrupt.

---

Example: [`examples/custom-tool.ts`](../examples/custom-tool.ts)
