import { modelGroups } from './reference-prose-models'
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
            'AI SDK telemetry settings, passed to every model call. Pair it with `registerTelemetry` from the AI SDK.',
          otel: 'GenAI spans for each turn, model call and tool call. On by default when `@opentelemetry/api` is installed; `false` turns it off, and `agentName` names the agent.',
          sandbox:
            'Runs bash and file tools through a sandbox provider or session. A provider is started lazily and its state is stored in the thread log.',
          sandboxIdleTimeoutMs:
            'Overrides the provider’s idle timeout. `false` never stops an idle sandbox.',
          sandboxStateStore: 'Where the sandbox state lives. Defaults to the thread log.',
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

export const controlGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Lifecycle and status',
    intro:
      'A thread outlives one turn. Read where it is, pause it, stop it, and inspect the mark a runtime stores so a later worker can continue from it.',
    entries: [
      {
        name: 'EAgentStatus',
        summary: 'Every status a thread can report.',
        members: {
          Idle: 'Nothing is running and no input is queued.',
          Running: 'A worker is driving a turn.',
          Stopping: 'The turn was asked to stop and is unwinding.',
          Paused: 'The thread stopped at a step boundary and keeps its place in the queue.',
          AwaitingApproval: 'A tool call is paused until `respondToApproval` answers it.',
          Completed: 'The last turn completed.',
          Cancelled: 'The last turn was cancelled by `stop`.',
          Failed: 'The last turn failed; the failure is in the thread log.',
          Recoverable:
            'A worker died mid-turn, or inputs are queued; another worker can resume it.',
        },
      },
      {
        name: 'AgentStatus',
        summary: 'What `agent.status`, `agent.pause` and `agent.stop` resolve with.',
        members: {
          status: 'The thread’s current status.',
          pendingInputs: 'Inputs queued and not yet run.',
          callId: 'The paused tool call, when the thread waits for an approval.',
          stopReason: 'The limit that stopped the turn, when it stopped at one.',
        },
      },
      {
        name: 'LifecycleMark',
        summary:
          'The mark a runtime stores beside a thread, so a later worker can continue from where this one stopped.',
        members: {
          status: 'The status the thread was left in.',
          through: 'The stored row index the mark covers.',
          reply:
            'The run id and row sequence of the reply a finished turn produced. A runtime keeps it so the output can be validated again without the model.',
          pendingAtPause: 'Inputs that were waiting when the thread paused.',
          stopReason: 'The limit that stopped the turn, when it stopped at one.',
        },
      },
      {
        name: 'RuntimeSnapshot',
        summary: 'What `runtime.inspect` reads without taking the thread’s lease.',
        members: {
          events: 'The stored rows in order.',
          live: 'Whether a worker currently holds the thread.',
          pendingInputs: 'Inputs queued and not yet run.',
          mark: 'The stored lifecycle mark, when there is one.',
          lastPendingId: 'The queue id of the last pending input.',
        },
        exampleFile: 'lifecycle-state',
      },
    ],
  },
  {
    title: 'Messages and turns',
    intro:
      'A message is plain text or an object that names its lane, so the model knows whether it hears the operator, the agent, a notice or untrusted data.',
    entries: [
      {
        name: 'SendInput',
        summary:
          'What `send` and `enqueue` accept: plain text, or an object with `text`, an optional `lane` and `from`, and attachments. Plain text lands in the operator lane.',
      },
      {
        name: 'SendLane',
        summary:
          'The lane a `send` message is placed in: `operator-said`, `agent-said`, `system-notice` or `system-untrusted`. `ELane` holds the same values, plus record-only lanes.',
      },
      {
        name: 'ELane',
        summary: 'Every lane a stored event can name.',
        members: {
          Operator: 'The operator’s message; the model answers it.',
          Agent: 'The agent’s own earlier reply.',
          Context: 'Harness context placed before the thread, such as project instructions.',
          Notice: 'A short notice the model should read, such as a steering message.',
          Untrusted: 'Data from outside the conversation, such as a fetched page.',
        },
      },
      {
        name: 'ETurnStatus',
        summary: 'How a turn ended.',
        members: {
          Completed: 'The model finished its reply.',
          Paused:
            'A tool call waits for an answer. `callId` names it and `reason` says what it waits for.',
          Idle: 'The turn found nothing to do.',
          Interrupted: '`interrupt()`, a control or a stop ended the turn before it finished.',
          HandoffPaused: 'The loop yielded at a pause boundary so another worker can continue.',
          Failed: 'A model or tool failure ended the turn. `message` and `cause` say what failed.',
          WaitingForModel: 'The turn waits for a model slot.',
          Parked:
            'A tool call handed its work outside the turn; `callId` names it and the result arrives later.',
        },
      },
      {
        name: 'TurnOutcome',
        summary:
          'The outcome the loop reports for one turn. Its fields depend on `status`; `TurnResult` adds `text`, `spend`, `output` and `stopReason`.',
      },
    ],
  },
  {
    title: 'Limits and approvals',
    intro:
      'Bound a turn with step, cost and time limits, validate its reply with a schema, and make a tool call wait for a human answer.',
    entries: [
      {
        name: 'ControlOptions',
        summary: 'The limits that `CreateAgentOptions` extends.',
        members: {
          maxSteps: 'A whole number of model steps, at least 1. No step limit when omitted.',
          maxCostUsd:
            'A dollar limit for the turn, at least 0. Priced steps are required, else `SdkCostUnknownError`; no cost limit when omitted.',
          timeoutMs: 'A whole number of milliseconds. No time limit when omitted.',
          stopWhen:
            'Checked at a step boundary, after the step’s tools settle. Never stops the turn when omitted.',
        },
      },
      {
        name: 'ControlState',
        summary: 'What `stopWhen` can read.',
        members: {
          steps: 'Model steps run in the turn so far.',
          costUsd: 'Spend so far, when every step was priced.',
          elapsedMs: 'Time since the turn started.',
        },
      },
      {
        name: 'EStopReason',
        summary: 'The limit that stopped a turn, read from `result.stopReason`.',
        members: {
          MaxSteps: '`maxSteps` was reached.',
          MaxCost: '`maxCostUsd` was reached.',
          Timeout: '`timeoutMs` elapsed.',
          StopWhen: '`stopWhen` returned true at a step boundary.',
        },
      },
      {
        name: 'StopReason',
        summary:
          'The string value of `EStopReason`: `max-steps`, `max-cost`, `timeout` or `stop-when`.',
      },
      {
        name: 'ToolApproval',
        summary:
          'Which tool calls may run. Use `approved` to allow, `denied` to refuse and `user-approval` or `true` to pause. `false`, a missing entry or no decision falls back to the tool’s `needsApproval`. A callback receives a `ToolApprovalRequest` and can return a promise.',
      },
      {
        name: 'ToolApprovalRequest',
        summary: 'What the approval callback receives.',
        members: {
          name: 'The tool name.',
          input: 'The input the model sent.',
          callId: 'The call id to answer with `respondToApproval`.',
        },
      },
      {
        name: 'EToolApproval',
        summary:
          'The named approval answers. `true` counts as `user-approval`, which pauses the turn and asks the operator.',
        members: {
          Approved: 'The call runs without asking.',
          Denied: 'The call does not run.',
          UserApproval:
            'The turn pauses and asks the operator, who answers with `respondToApproval`.',
        },
      },
      {
        name: 'ApprovalAnswer',
        summary: 'What `respondToApproval` accepts.',
        members: {
          callId: 'The paused call.',
          approved: 'Whether the call may run.',
        },
      },
      {
        name: 'SdkOutputError',
        summary:
          'The turn ended without a result that matches the `output` schema, after its retries.',
        members: {
          issues: 'One message per schema violation, or the missing finish call.',
        },
      },
      {
        name: 'OutputValidator',
        summary:
          'Your own check of a validated result. It may return a promise, and a returned reason becomes the tool error the model reads.',
      },
      {
        name: 'OutputRejection',
        summary: 'A reason to reject a result, or nothing to accept it.',
      },
      {
        name: 'FINAL_ANSWER_TOOL_NAME',
        summary:
          'The name of the finish tool the SDK adds when `output` is set: `final_answer`. The turn ends when a successful call settles.',
      },
      {
        name: 'DefaultCompaction',
        summary:
          'The compaction the SDK runs when the model’s context window is known. It summarizes the older turns at the threshold, keeps the recent ones and shortens their tool results.',
        members: {
          decide:
            'Reports a rotate when the projected request passes the threshold and a prefix can be replaced, and a hold otherwise.',
          relieve:
            'Writes the summary, then reports that the thread rotated so the next step rebuilds its prompt.',
        },
      },
      {
        name: 'CompactionOptions',
        summary: 'The parts of `CompactionSettings` a caller may tune.',
        members: {
          threshold: 'The fraction of the window at which compaction starts. 0.9 by default.',
          keepRecentTokens:
            'Tokens of recent turns kept word for word beside the summary. 20000 by default.',
          toolResultChars:
            'Characters a kept tool result may spend before it is shortened. 2000 by default.',
        },
      },
      {
        name: 'CompactionSettings',
        summary: 'The resolved compaction settings.',
        members: {
          threshold: 'The fraction of the window at which compaction starts.',
          keepRecentTokens: 'Tokens of recent turns kept beside the summary.',
          toolResultChars: 'Characters a kept tool result may spend.',
        },
      },
      {
        name: 'DEFAULT_COMPACTION',
        summary: 'The default settings: a 0.9 threshold, 20000 kept tokens and 2000 characters.',
      },
      {
        name: 'SdkCostUnknownError',
        summary: '`maxCostUsd` was set, but a step reported no price.',
        members: {
          spentUsd: 'The dollars priced before the unpriced step.',
        },
      },
      {
        name: 'SdkApprovalError',
        summary:
          'A tool or an approval is pending on a different call ID, the call is already settled, or `approved` is not a boolean.',
      },
    ],
  },
  ...modelGroups,
]
