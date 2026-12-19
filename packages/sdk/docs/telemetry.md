# Telemetry

The SDK emits OpenTelemetry spans for each turn, model call and tool call. Register an OTel SDK in
your process and the spans reach your exporter. You write no adapter.

## Turn on OpenTelemetry

Install the OpenTelemetry API and an SDK. `@opentelemetry/sdk-node` registers both with one call.

```sh
bun add @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/sdk-trace-base
```

Start the OTel SDK before you create the agent.

```ts
import { createAgent } from '@byatlas/agent-sdk'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-base'

new NodeSDK({ serviceName: 'atlas-agent', traceExporter: new ConsoleSpanExporter() }).start()

const agent = createAgent({
  model: 'anthropic/claude-opus-4.5',
  threadId: 'support-42',
  otel: { agentName: 'support-agent' },
})

await agent.send('Summarise the open tickets.')
```

`@opentelemetry/api` is an optional peer. With no OTel SDK registered, every span is a no-op and
costs almost nothing. The SDK loads the API at runtime, so an app that never installs it works
unchanged.

## What each span carries

Each turn opens an `invoke_agent` span. Each model request is a `chat` span under it, and each tool
call is an `execute_tool` span.

| Span           | Attributes                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| `invoke_agent` | `gen_ai.operation.name`, `gen_ai.agent.name`, `gen_ai.agent.id`, `gen_ai.conversation.id`, provider, model, status   |
| `chat`         | `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, usage tokens, finish reason, first-chunk ms |
| `execute_tool` | `gen_ai.operation.name`, `gen_ai.tool.name`, `gen_ai.tool.call.id`, `gen_ai.conversation.id`, outcome                |

The conversation id is the thread id. Agent id also defaults to the thread id. Pass `otel: false` to
turn the spans off, and `otel: { agentName }` to name the agent on the `invoke_agent` span.
`atlas.first_chunk_ms` keeps the first time the mark was set on a span, so a repeated mark never
moves it.

Check the result in your trace viewer: one trace per turn, with the model and tool spans inside it.

## AI SDK spans

The SDK passes the AI SDK `telemetry` option through to every model call. Use it when you want the AI
SDK's own spans and events, for example its per-step and tool-execution events.

```ts
import { createAgent } from '@byatlas/agent-sdk'
import { registerTelemetry } from 'ai'

registerTelemetry(myIntegration)

const agent = createAgent({
  model: 'anthropic/claude-opus-4.5',
  telemetry: { functionId: 'ticket-triage', recordInputs: false },
})
```

An integration you register sees the AI SDK lifecycle events. Your OTel setup receives the SDK's
GenAI spans at the same time, so you can keep both or use only one.

## Redaction and telemetry

The SDK's own spans carry metadata, not content. When `createAgent` has a `redact`, a failed model
call puts its exception message, its stack trace and the span status message through the redactor
before the span leaves the process. A tool that throws does not put its message on a span at all.
See [Redaction](./redaction.md#spans-and-telemetry).

The AI SDK `telemetry` option is different: it exports the raw prompt and the raw reply. So with
`redact` set, the SDK passes `recordInputs: false` and `recordOutputs: false` to it, whether you pass
the option here or register the integration globally with `registerTelemetry`. An integration still
sees the call, its model and its usage, and no content.

```ts
const agent = createAgent({
  model: 'anthropic/claude-opus-4.5',
  redact: redactSecrets({ values: [process.env.GITHUB_TOKEN ?? ''] }),
  telemetry: { functionId: 'ticket-triage' },
})
```

Pass `recordInputs: true` or `recordOutputs: true` yourself only when your exporter may hold the
raw content.

## See a working example

[`examples/telemetry.ts`](../examples/telemetry.ts)
