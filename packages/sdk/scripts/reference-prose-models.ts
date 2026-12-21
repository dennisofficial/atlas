import type { ReferenceGroupProse } from './reference-prose-types'

export const modelGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Models',
    intro:
      'Pass an AI SDK model, a gateway model id, or implement `ModelPort` to answer with your own transport. A function form is called before every model step, so a different answer takes effect on the next step.',
    entries: [
      {
        name: 'artifactModel',
        summary:
          'Build an AI SDK `LanguageModelV4` from a token an artifact worker reads from its env, so a Claude-plan or Codex-plan OAuth token gets the provider shaping the agent uses.',
        members: { args: 'The model options.' },
      },
      {
        name: 'ArtifactModelArgs',
        summary:
          'The `artifactModel` options: the `provider`, its `kind`, the `token` from `env`, the provider `model` id, and optional `accountId`, `effort` and `fetch`.',
        members: {
          provider: 'The provider whose model to build, such as `anthropic`.',
          kind: 'Whether the token is an OAuth access token (`oauth`) or an API key (`api-key`).',
          token: 'The value the worker read from its env, such as `env.CLAUDE_TOKEN`.',
          model: "The model id for the credential's provider.",
          accountId: 'The provider account id, such as the ChatGPT account id for `openai:oauth`.',
          effort: 'The reasoning effort as a plain string, such as `medium`, its default.',
          fetch: 'The provider transport, for tests.',
        },
      },
      {
        name: 'ModelSource',
        summary:
          'A model, a gateway model id such as `anthropic/claude-opus-4.5`, or a function the SDK calls before every model step. The function may return a promise, and the SDK awaits it before the step.',
      },
      {
        name: 'ModelAnswer',
        summary:
          'A Vercel AI SDK language model, or a `ModelPort`. The SDK wraps an AI SDK model in a port once and reuses it while the same model object is returned.',
      },
      {
        name: 'ModelPort',
        summary:
          'Implement a model backend: subclass it with an `identity` and a `step` that returns a `ModelStepResult`.',
        members: {
          identity: 'The provider id and model id the SDK reports for analytics and the prompt.',
          traits:
            'Optional capabilities: the context window, image support, the token price and the auth kind.',
          failover:
            'Optional hook the loop asks after a retryable provider failure, to switch to another account.',
          step: 'Runs one model step with the assembled context and the tool declarations, and returns the reply parts, the tool calls, the finish reason and the usage.',
        },
        exampleFile: 'model-port',
      },
      {
        name: 'ModelStepResult',
        summary: 'What one `ModelPort.step` returns.',
        members: {
          parts: 'The reply parts: text and reasoning, in order.',
          toolCalls: 'The tool calls the model asked for.',
          finishReason: 'Why the model stopped.',
          usage:
            'Tokens used by the step. Leave it out when the provider reports none; the spend is then unknown, not zero.',
          billedUsd:
            'Dollars the AI Gateway charged for the step, when it ran through the gateway. Leave it out when the provider reported no charge.',
          ranFast:
            'Set when the provider served the step at its fast speed, for traces and analytics.',
        },
      },
      {
        name: 'EFinishReason',
        summary: 'Why a model step stopped.',
        members: {
          Stop: 'The model finished its reply.',
          Length: 'The reply reached the output token limit.',
          ToolCalls: 'The model asked for one or more tool calls.',
          ContentFilter: 'A provider content filter stopped the reply.',
          Error: 'The provider reported an error for the step.',
          Other: 'Any other reason the provider gave.',
        },
      },
      {
        name: 'ProviderIdentity',
        summary: 'The provider and model the SDK reports for a model port.',
        members: {
          id: 'The provider id, such as `anthropic`. A gateway id keeps its owner prefix.',
          modelId: 'The model id the provider uses.',
        },
      },
      {
        name: 'Assembled',
        summary: 'The assembled context the loop hands to a model step.',
        members: {
          system: 'The system blocks, in order. A volatile block is rebuilt on every step.',
          messages: 'The thread messages, each with the record row it came from.',
          requestOptions: 'Provider options to send with the request, when the loop set any.',
        },
      },
    ],
  },
]
