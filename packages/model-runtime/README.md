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

| Import                                     | Use it for                                                  |
| ------------------------------------------ | ----------------------------------------------------------- |
| `@dltech/atlas-model-runtime`              | The adapter, the factory and the failure types.             |
| `@dltech/atlas-model-runtime/ai-sdk-model` | `createAiSdkModelPort` alone, without the provider factory. |
| `@dltech/atlas-model-runtime/failure`      | `normalizeProviderFailure` alone.                           |

## Capabilities

### Build a model port

- `createProviderModel({ ref, credentials, effort, fast?, fetch? })` returns the provider's `LanguageModelV4` for a core `ModelRef`.
  Supply `effort` as a function that returns `EEffort`. The optional `fast` function returns a boolean.
- `new AiSdkModelPort({ model })` wraps the model as a `ModelPort` from `@dltech/atlas-core`.
  Only `model` is required. Pass `card`, a `ModelCard` or a function that returns one, to give `traits()` the image limits, context window and cost of the model.
  Pass `auth` to give `traits()` the credential kind. Pass `providerOptions` and `telemetry` (an AI SDK `TelemetryOptions`) to send them with each request.
  Set output limits on the AI SDK model with `wrapLanguageModel` and `defaultSettingsMiddleware`.
  Inference.net Kimi K3 Fast attempts that spend five minutes reasoning without text or a tool call report a retryable `StreamStallError`. This deadline stops at the first output. It does not limit the turn or the length of a streamed answer.
  On a direct OpenAI `gpt-6.2` to `gpt-6.9`, `toProviderPrompt` moves the trailing live-roster messages (running shells, agents and services) into `requestOptions.openai.instructions`, which that API reads after the input, so the cached prefix stays identical between steps. Every other provider and model keeps them in the input.
- `createAiSdkModelPort(model, settings?)`: an `AiSdkModelPort` that looks up the model's catalogue card for
  its traits. `settings` is an `AiSdkModelSettings`.

### Handle a fast refusal

- `EFastRefusal` and `FastRefusal`: the refusal of a fast request. `createProviderModel` calls
  `onFastRefused` with one when the provider refuses a fast request. The call then runs at standard
  speed.

### Read a credential

- `CredentialError` and `ECredentialFailure`: throw one from a `CredentialPort` when a credential is
  missing, unreadable or expired. `CredentialError.providerRefused` says the provider refused the
  credential.

### Resolve media

- `MediaSource`: the port that answers URLs, bytes and missing hashes for a hash list. Pass it as the
  `mediaSource` argument of `AiSdkModelPort`.
- `mediaHashesOf(messages)`: the media hashes in a message list, for a `MediaSource`.

### Attribute a Claude subscription call

- `CLAUDE_CODE_VERSION`: the Claude Code version in the `x-anthropic-billing-header` that the
  Anthropic adapter adds to a Claude plan request.

### Normalise a failure

- `normalizeProviderFailure({ cause, message, providerId, modelId, cancelled, nowMs })`: turn a
  provider error into a core `NormalizedProviderFailure` with its provenance.

### Trace a provider call

- `tracedLanguageModel({ model, trace, call })`: wrap a `LanguageModelV4` so each generate or stream
  call is one observability span.

## Usage

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAiSdkModelPort } from '@dltech/atlas-model-runtime'

const model = createAiSdkModelPort(anthropic('claude-haiku-4-5'))
```

## Rules

- Use the adapters outside `@dltech/atlas-core`. They read the clock and use `node:crypto` for Claude subscription requests.
- `createProviderModel` throws if the provider has no adapter.

## See also

- [docs/architecture.md](../../docs/architecture.md) for the package shape.
