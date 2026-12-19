import type { ReferenceGroupProse } from './reference-prose-types'

export const creatingGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Creating an agent',
    intro:
      'Pass a `model` to `createAgent`. You can also supply tools, plugins, a system prompt and a store or runtime. The agent loads the thread when it first needs the history.',
    entries: [
      {
        name: 'createAgent',
        summary: 'Creates an agent without reading the store.',
        members: {
          options:
            'The model, the tools, the system prompt and the options below. `model` is the only required field.',
        },
        exampleFile: 'basic',
      },
      {
        name: 'CreateAgentOptions',
        summary:
          'Everything `createAgent` accepts. It extends the limits and output options in `ControlOptions`.',
        members: {
          model:
            'The model, a gateway model id, or a function the SDK calls before every model step.',
          systemPrompt: 'Text placed before the thread.',
          tools: 'AI SDK tools or `ToolDefinition` instances.',
          plugins: 'Plugins that add tools, hooks, prompts and events.',
          store:
            'Where the thread log lives. Defaults to an in-memory store, and `runtime` replaces it.',
          runtime:
            'A durable inbox and one writer per thread, instead of `store`. Pass one or the other.',
          toolApproval:
            'Which tool calls must wait for an answer. When omitted, a tool’s own `needsApproval` still decides.',
          analytics:
            'Anonymous analytics, sent by default. `false` opts out, and so do `DO_NOT_TRACK=1` and `ATLAS_TELEMETRY_DISABLED=1`.',
          threadId: 'The thread inside the store. Defaults to `main`.',
          cwd: 'The working directory. Defaults to `process.cwd()`.',
          providerOptions:
            'Provider options on every model call, such as gateway `user` and `tags`. A per-request cache key still wins.',
          telemetry:
            'AI SDK telemetry settings, passed to every model call. Pair it with `registerTelemetry` from the AI SDK. With `redact` set, `recordInputs` and `recordOutputs` default to `false`.',
          otel: 'GenAI spans for each turn, model call and tool call. On by default when `@opentelemetry/api` is installed; `false` turns it off, and `agentName` names the agent. With `redact` set, the free text on a span passes through the redactor.',
          sandbox:
            'Runs bash and file tools through a sandbox provider or session. A provider is started lazily and its state is stored in the thread log.',
          sandboxIdleTimeoutMs:
            'Overrides the provider’s idle timeout. `false` never stops an idle sandbox.',
          sandboxStateStore: 'Where the sandbox state lives. Defaults to the thread log.',
          onActivity:
            'Called when a model call or a tool call starts, so a consumer can report the phase without reading the event stream.',
          contextRelief:
            'Compaction that runs when the projected thread nears the window. Passing one replaces the default.',
          compaction:
            'The default compaction: `false` turns it off, and an object tunes its threshold, kept tokens and tool-result length.',
          output:
            'The shape of the turn’s result. The SDK adds a finish tool whose input is this schema and resolves its answer as `result.output`.',
          outputRetries:
            'How many times a turn that ends without a valid result is asked again. Three by default.',
          outputValidate:
            'Checks a result that passed the schema. Return a reason to send it back to the model, or nothing to accept it.',
          maxSteps: 'Stops after this many model steps in a turn. No step limit when omitted.',
          maxCostUsd:
            'Stops once the turn’s reported spend reaches this many dollars. No cost limit when omitted.',
          timeoutMs:
            'Signals cancellation after this many milliseconds. No time limit when omitted.',
          stopWhen:
            'Stops at a step boundary when it returns true. Never stops the turn when omitted.',
          overrides:
            'Replaces individual loop dependencies such as `retry`, `onChunk` and `spend`. Each value wins over the default.',
        },
      },
      {
        name: 'Agent',
        summary:
          'The handle `createAgent` returns. `send`, `resume` and `respondToApproval` settle to a `TurnResult`; the other methods read or change the thread’s lifecycle.',
        members: {
          threadId: 'The thread this agent drives, when it was built by `createAgent`.',
          status: 'Reads the thread’s status, including queued inputs and the paused call.',
          pause: 'Pauses an active turn so it can resume later. An executing tool finishes first.',
          stop: 'Cancels the running turn, or marks an idle thread cancelled.',
          close: 'Stops the agent and ends its sandbox session.',
          resume:
            'Continues outstanding work and drains queued inputs. Resolves `idle` when there is nothing to do.',
          enqueue:
            'Requires a runtime. Persists one input and returns its inbox ID without starting a worker. An `idempotencyKey` makes a repeated delivery return the first ID; a runtime that cannot keep one rejects with `RuntimeCapabilityError`.',
          respondToApproval:
            'Answers a paused tool call and continues the turn. Rejects with `SdkApprovalError` when the call is no longer paused.',
          send: 'Runs a turn when idle, or steers the running turn at its next step.',
          interrupt: 'Aborts the running turn; its `send` resolves with the interrupted outcome.',
          on: 'Subscribes to one event kind and returns an unsubscribe function.',
          events: 'Reads the live event stream. It never ends on its own.',
          snapshot:
            'Reads status and stored rows together. The SQL runtimes use one consistent snapshot.',
          history: 'Reads the stored record of the thread.',
          lastText: 'Reads the last assistant text, or `undefined`.',
        },
        exampleFile: 'lifecycle',
      },
      {
        name: 'TurnResult',
        summary:
          'The turn outcome, plus `text` (the final assistant text when the turn completed), `spend` (its tokens, and its dollars when the model declares a price), `output` (the reply parsed with the `output` schema) and `stopReason`.',
      },
    ],
  },
]
