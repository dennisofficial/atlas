# Models

The `ModelSource` you pass as `model` can be an AI SDK 7 language model (`LanguageModelV4`), a `ModelPort`, or a function that returns one. The
function form lets you change the model between steps.

## Any AI SDK model

Pass the model object that the provider package returns.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })
```

The SDK wraps the object in a model port and reuses that port while you keep returning the same
object. A different object gets its own port.

## A function that picks the model

Pass a function that returns a `ModelAnswer` (a model object or a port). The SDK calls it before every model step, so a changed answer takes effect on the
next step.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { openai } from '@ai-sdk/openai'
import { createAgent, type ModelAnswer } from '@byatlas/agent-sdk'

let preferFast = true

const pick = (): ModelAnswer => (preferFast ? openai('gpt-5-mini') : anthropic('claude-opus-4-5'))

const agent = createAgent({ model: pick })

await agent.send('Say hello with the fast model.')
preferFast = false
await agent.send('Now answer with the other model.')
```

A function can return a promise. The SDK resolves the model as the turn opens and again before model calls. Don’t advance a queue or count model calls inside the function. Return a stable model until you intentionally change it. Reuse the same object to reuse its adapter.

## Keys and settings

The SDK does not read API keys. Each AI SDK provider reads its own environment variables and its
own settings. The provider call sets only what it accepts:

```ts
anthropic('claude-opus-4-5')
```

A provider call takes no generation options such as temperature or an output-token limit. Set those
on the model with AI SDK middleware. The SDK sends the assembled messages through the wrapped model:

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { wrapLanguageModel } from 'ai'
import { createAgent } from '@byatlas/agent-sdk'

const model = wrapLanguageModel({
  model: anthropic('claude-opus-4-5'),
  middleware: {
    transformParams: async ({ params }) => ({ ...params, temperature: 0.2, maxOutputTokens: 800 }),
  },
})

const agent = createAgent({ model })
```

The SDK reads the provider id and the model id from the model object for analytics and the prompt.
It does not read pricing or a context window from an AI SDK model, so those stay unknown unless you
supply a `ModelPort` (see [Usage, cost and capabilities](#usage-cost-and-capabilities)).

## Vercel AI Gateway

Pass a model id string to send it through the Vercel AI Gateway. You need no provider package and no
adapter. The AI SDK reads `AI_GATEWAY_API_KEY`, or the OIDC token on Vercel.

```ts
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: 'anthropic/claude-opus-4.5' })
```

The SDK looks the model up in the gateway catalogue, so the context window and the image
capabilities come from there. The gateway also reports what it charged for each step, so the turn's
`spend.costUsd` is that charged amount, and `spend.source` is `ESpendSource.Gateway`. It is a bill,
not an estimate. A model id the catalogue does not list still runs and still reports its charged
cost; only its context window stays unknown.

The same string works from a factory, so a turn can change model between steps.

### Gateway reporting and routing

Send gateway options with `providerOptions`. The gateway reads `user` for spend attribution and `tags`
for reporting and filtering.

```ts
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: 'anthropic/claude-opus-4.5',
  providerOptions: {
    gateway: { user: 'user-42', tags: ['support', 'triage'] },
  },
})
```

The SDK also sets `gateway.sessionId` to the thread id so the gateway keeps one conversation on one
cache-affine upstream. Your own options merge with it, and the thread id wins. Check the result in
the gateway dashboard: the request carries your tags and the thread's session id.

Other providers take their own keys under `providerOptions`, in the same shape.

See a working example: [`examples/gateway.ts`](../examples/gateway.ts).

## A custom provider

Build a model with any AI SDK provider package, including an OpenAI-compatible endpoint.

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent } from '@byatlas/agent-sdk'

const provider = createOpenAICompatible({
  name: 'my-provider',
  baseURL: 'https://api.example.com/v1',
  apiKey: process.env.MY_API_KEY,
  includeUsage: true,
})

const agent = createAgent({ model: provider.chatModel('my-model') })
```

### Token usage from an OpenAI-compatible endpoint

Atlas streams model calls even when you use `agent.send()`. Many OpenAI-compatible servers omit token counts from streams unless you ask. `includeUsage: true` adds `stream_options: { include_usage: true }` to the request.

```ts
const { spend } = await agent.send('Hello')
console.log(spend?.inputTokens, spend?.outputTokens)
```

With `asAiSdkAgent`, read `result.totalUsage` after `generate()` or `await result.totalUsage` after `stream()`. If your endpoint rejects `stream_options`, remove `includeUsage`. Atlas still counts any usage the server sends. An unreported count is `undefined`, not zero.

## Retry

The loop retries a model call that fails in a way the provider marks transient. The default policy
allows 5 attempts and doubles the wait from 1 second, with jitter, up to a 10 second cap. It honours
a provider `Retry-After` up to 60 seconds, and gives up when the provider asks for longer. Each
retry emits a `retrying` live event with `attempt`, `maxAttempts`, `reason` and `delayMs`.

Replace the policy with `overrides.retry`. See [Advanced](./advanced.md#overrides).

## Failover

A `ModelPort` may implement `failover`. After a retryable credential or quota failure the loop calls
`failover({ failure, tried })`. Return `{ type: 'switched', left: '<account>' }` to switch accounts
and try the step again, or `{ type: 'none' }` to let the turn fail. The loop never asks for the same
account twice in one step. An AI SDK model has no failover hook, so it always answers `none`.

## Usage, cost and capabilities

Return `usage` from `step` so the spend ledger and the `sdk turn ended` analytics know the tokens. A
step that reports no `usage` is recorded as unknown, not as zero.

A model port declares its capabilities in `traits()`:
- `contextWindow` is the window the compaction decision reads. A model that declares none reports
  `0`, so `contextRelief` sees no room to measure against.
- `imageTier` and `image` decide how an image reaches the provider.
- `cost` prices the turn. Return `{ inputPerMillion, outputPerMillion, cacheReadPerMillion,
  cacheWritePerMillion }`, and `outcome.spend.costUsd` is set from the step usage. Without `cost`,
  the dollars are omitted and the tokens are still reported.
- `auth` names the credential kind.

An AI SDK model passed straight to `createAgent` declares no cost and no context window, so its
turns report any tokens the provider returns but no dollars.

## Write your own ModelPort

A `ModelPort` is the raw model interface. Subclass it to call a backend the AI SDK does not wrap.
Supply an `identity` and a `step` that returns a `ModelStepResult`. `ProviderIdentity` names the backend (`id`) and model (`modelId`). Each `ToolDeclaration` in `step` describes a tool the model can request. The model returns calls; Atlas dispatches them.

```ts
import {
  EFinishReason,
  ModelPort,
  createAgent,
  type Assembled,
  type ModelStepResult,
  type ProviderIdentity,
  type ToolDeclaration,
} from '@byatlas/agent-sdk'

class EchoModel extends ModelPort {
  override readonly identity: ProviderIdentity = { id: 'echo', modelId: 'echo-1' }

  override traits() {
    return { contextWindow: 200_000, cost: { inputPerMillion: 3, outputPerMillion: 15 } }
  }

  async step(_args: {
    assembled: Assembled
    tools: readonly ToolDeclaration[]
    signal: AbortSignal
  }): Promise<ModelStepResult> {
    return {
      parts: [{ type: 'text', text: 'echo' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
      usage: { inputTokens: 12, outputTokens: 3 },
    }
  }
}

const agent = createAgent({ model: new EchoModel() })
```

`step` also receives the abort `signal`, an optional `onChunk` filter for streaming, the
`toolChoice`, a `call` tag naming the call's purpose, and an `onUsage` callback for tokens the
provider reports early. Honour the signal: a `timeoutMs` limit and `interrupt()` both abort it.

`EFinishReason` is `stop`, `length`, `tool-calls`, `content-filter`, `error` or `other`.

## Artifact AI credentials

`artifactModel` builds a `LanguageModelV4` from a credential that a published artifact declared in `artifact.json` and reads through its worker's `env.AI` stub. It adapts the credential into the model runtime's `CredentialPort`, so Claude-plan OAuth and Codex-plan OAuth get the provider shaping the agent already uses.

```ts
import { artifactModel } from '@byatlas/agent-sdk'

const model = artifactModel({
  ai: env.AI,
  credential: 'anthropic:oauth',
  model: 'claude-sonnet-4-5',
  effort: EEffort.Medium,
})
```

- `ai` is the worker's `env.AI`: `credential(name)`, `refresh(credential)` and `rotate(credential, tried?)`.
- `credential` is one `<provider>` or `<provider>:<kind>` name the artifact declared. The provider picks the model runtime adapter; `model` is that provider's model id, and for `gateway` it is the gateway model id.
- `effort` defaults to `EEffort.Medium`. `fetch` overrides the provider transport, which tests use.

The helper reads the credential and reuses it for up to 60 seconds, and never past an OAuth token's expiry, so a change in the account settings reaches the artifact within a minute. When the provider refuses it, the runtime's credential retry calls `env.AI.refresh` and retries with the new token. On a credential-scoped quota failure it calls `env.AI.rotate` and retries, once per remaining account, only before output has streamed; when no account is left it rethrows the provider failure.

For a plain API key, skip the helper: `createGateway({ apiKey: (await env.AI.credential('gateway')).apiKey })`.

The types are exported too: `ArtifactAi` is the stub, `ArtifactAiCredential` with its `ArtifactAiOauthCredential` and `ArtifactAiApiKeyCredential` arms is the credential, and `ArtifactModelArgs` is the options shape.

---

Example: [`examples/switch-models.ts`](../examples/switch-models.ts),
[`examples/custom-provider.ts`](../examples/custom-provider.ts),
[`examples/model-port.ts`](../examples/model-port.ts)
