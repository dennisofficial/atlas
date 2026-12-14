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

| Import                                     | Use it for                                                        |
| ------------------------------------------ | ----------------------------------------------------------------- |
| `@dltech/atlas-model-runtime`              | The adapters, the `ModelPort`, the factory and the failure types. |
| `@dltech/atlas-model-runtime/ai-sdk-model` | `createAiSdkModelPort` alone, without the provider factory.       |
| `@dltech/atlas-model-runtime/failure`      | `normalizeProviderFailure` alone.                                 |

## Capabilities

### Build a model port

- `createProviderModel({ ref, credentials, effort, fast, fetch })`: the provider `LanguageModelV4`
  for a core `ModelRef`.
- `new AiSdkModelPort({ model, card, identity, auth, mediaSource, log })`: wrap a
  `LanguageModelV4` as a `ModelPort`. Output limits and provider settings are configured on the AI
  SDK model, such as with `wrapLanguageModel` and `defaultSettingsMiddleware`.
- `createAiSdkModelPort(model)`: an `AiSdkModelPort` that looks up the model's catalogue card for
  its traits.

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

- Keep this package pure. It reads no filesystem, network, clock or database beyond the AI SDK call.
- A new provider is a new case in `createProviderModel` in `src/providers/index.ts`, plus its id in
  `src/provider-ids.ts`.

## See also

- [docs/architecture.md](../../docs/architecture.md) for the package shape.
