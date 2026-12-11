# Models

`model` accepts any Vercel AI SDK model, or a function that returns one. The function form lets
you change the model between steps.

## Any AI SDK model

Pass the model object that the provider package returns.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })
```

## A function that picks the model

Pass a function. The SDK calls it before every model step, so a changed answer takes effect on the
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

A function can return a promise. The SDK awaits it before each step.

## Keys and settings

The SDK does not read API keys. Each AI SDK provider reads its own environment variables and its
own settings. Set the model id, temperature, output limit and similar options on the provider call:

```ts
anthropic('claude-opus-4-5')
```

The SDK reads the provider id and the model id from the model object for analytics. It reuses one
model port while the model object stays the same.

## A custom provider

Build a model with any AI SDK provider package, including an OpenAI-compatible endpoint.

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent } from '@byatlas/agent-sdk'

const provider = createOpenAICompatible({
  name: 'my-provider',
  baseURL: 'https://api.example.com/v1',
  apiKey: process.env.MY_API_KEY,
})

const agent = createAgent({ model: provider.chatModel('my-model') })
```

## Write your own ModelPort

A `ModelPort` is the raw model interface. Subclass it to call a backend the AI SDK does not wrap.
Supply an `identity` and a `step` that returns a `ModelStepResult`.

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
  readonly identity: ProviderIdentity = { id: 'echo', modelId: 'echo-1' }

  async step(_args: {
    assembled: Assembled
    tools: readonly ToolDeclaration[]
    signal: AbortSignal
  }): Promise<ModelStepResult> {
    return {
      parts: [{ type: 'text', text: 'echo' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
    }
  }
}

const agent = createAgent({ model: new EchoModel() })
```

Return `usage` from `step` so the spend ledger and the `sdk turn ended` analytics know the cost. A
step that reports no `usage` is recorded as unknown, not as zero.

A custom `ModelPort` prices its tokens by returning `cost` from `traits()`. `outcome.spend.costUsd`
is then set; without `cost`, the dollars are omitted and the tokens are still reported.

---

Example: [`examples/switch-models.ts`](../examples/switch-models.ts),
[`examples/custom-provider.ts`](../examples/custom-provider.ts),
[`examples/model-port.ts`](../examples/model-port.ts)
