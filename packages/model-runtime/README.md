# @dltech/atlas-model-runtime

The AI SDK model adapters. This package turns a provider and a model id into a core `ModelPort`
over the AI SDK. It also normalises a provider failure into a core `NormalizedProviderFailure`.
An agent loop runs a `ModelPort`.

## Owns

- The provider models: Anthropic, OpenAI, OpenRouter, inference and the AI Gateway, each as an AI
  SDK `LanguageModelV4`.
- `AiSdkModelPort`, the `ModelPort` over the AI SDK, and its chunk, message and tool conversion.
- The failure normalisation: a provider error becomes a core `NormalizedProviderFailure`.
- The credential read before a call, and the retry of a refused credential.

## Does not own

- The loop that drives a model step: `@dltech/atlas-agent`.
- The session model factory, account rotation and the config refresh: `apps/api`.
- The model catalogue: `@dltech/atlas-models`.

## Entry points

| Import                        | Use it for                                                       |
| ----------------------------- | ---------------------------------------------------------------- |
| `@dltech/atlas-model-runtime` | The adapters, the `ModelPort`, the factory and failure handling. |

## Capabilities

### Build a model port

- `createAgentModel({ name, effort, fast, maxTokens, apiKey, credentials, fetch })`: the quick path.
  `name` is `"<provider>/<model>"`. It returns a core `ModelPort`. Pass an `apiKey` or a
  `credentials` port, not both. It throws `MissingCredentialsError` when it has neither.
- `createProviderModel({ ref, credentials, effort, fast, fetch })`: the provider `LanguageModelV4`
  for a core `ModelRef`, without the `ModelPort` wrapper.
- `new AiSdkModelPort({ model, card, identity, auth, mediaSource, log, maxOutputTokens })`: wrap a
  `LanguageModelV4` as a `ModelPort`. `maxOutputTokens`, when set, caps the output tokens of every
  step.
- `StaticKeyCredentials`: a core `CredentialPort` over one API key. `read` returns an
  `EAuthKind.ApiKey` credential and `discard` does nothing.

### Normalise a failure

- `normalizeProviderFailure({ cause, message, providerId, modelId, cancelled, nowMs })`: turn a
  provider error into a core `NormalizedProviderFailure` with its provenance.

### Trace a provider call

- `tracedLanguageModel({ inner, trace, ... })`: wrap a `LanguageModelV4` so each generate or stream
  call is one observability span.

## Usage

```ts
import { createAgentModel } from '@dltech/atlas-model-runtime'

const model = createAgentModel({
  name: 'anthropic/claude-haiku-4-5',
  apiKey: process.env.ANTHROPIC_API_KEY,
  maxTokens: 4096,
})
```

## Rules

- Keep this package pure. It reads no filesystem, network, clock or database beyond the AI SDK call.
- A new provider is a new case in `createProviderModel` in `src/providers/index.ts`, plus its id in
  `src/provider-ids.ts`.

## See also

- [docs/architecture.md](../../docs/architecture.md) for the package shape.
