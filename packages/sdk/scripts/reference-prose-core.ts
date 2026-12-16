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
        exampleFile: 'basic',
      },
      {
        name: 'CreateAgentOptions',
        summary:
          'Everything `createAgent` accepts. It extends the limits and output options in `ControlOptions`.',
        members: {
          model: 'The model, or a function the SDK calls before every model step.',
          systemPrompt: 'Text placed before the thread.',
          tools: 'AI SDK tools or `ToolDefinition` instances.',
          plugins: 'Plugins that add tools, hooks, prompts and events.',
          store: 'Where the thread log lives. Defaults to an in-memory store.',
          runtime: 'A durable inbox and one writer per thread, instead of `store`.',
          toolApproval: 'Which tool calls must wait for an answer.',
          analytics: 'Anonymous analytics. `false` opts out.',
          threadId: 'The thread inside the store. Defaults to `main`.',
          cwd: 'The working directory. Defaults to `process.cwd()`.',
          contextRelief: 'Supplies compaction when the thread nears the context window.',
          output: 'Validates the turn’s final reply and resolves it as `result.output`.',
          maxSteps: 'Stops after this many model steps in a turn.',
          maxCostUsd: 'Stops once the turn’s reported spend reaches this many dollars.',
          timeoutMs: 'Stops once the turn has run this long.',
          stopWhen: 'Stops at a step boundary when it returns true.',
          overrides: 'Replaces individual loop dependencies such as `retry`.',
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
          resume:
            'Continues outstanding work and drains queued inputs. Idle when there is nothing to do.',
          enqueue: 'Stores an input without running a turn. Resolves with its queue id.',
          respondToApproval: 'Answers a paused tool call and continues the turn.',
          send: 'Runs a turn when idle, or steers the running turn at its next step.',
          interrupt: 'Aborts the running turn; its `send` resolves with the interrupted outcome.',
          on: 'Subscribes to one event kind and returns an unsubscribe function.',
          events: 'Reads the live event stream. It never ends on its own.',
          history: 'Reads the stored record of the thread.',
          lastText: 'Reads the last assistant text, or `undefined`.',
        },
        exampleFile: 'lifecycle',
      },
      {
        name: 'TurnResult',
        summary:
          'The turn outcome, plus the final assistant text, the turn’s spend and the validated output.',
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
          Recoverable: 'A worker died mid-turn; another worker can resume it.',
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
        summary: 'What `send` and `enqueue` accept. Plain text lands in the operator lane.',
      },
      {
        name: 'SendLane',
        summary:
          'The lane a `send` message is placed in. `ELane` holds the same values, plus record-only lanes.',
      },
      {
        name: 'ELane',
        summary: 'Every lane a stored event can name.',
      },
      {
        name: 'ETurnStatus',
        summary: 'How a turn ended.',
      },
      {
        name: 'TurnOutcome',
        summary: 'The outcome the loop reports for one turn.',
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
        summary: 'The limits and output schema that `CreateAgentOptions` extends.',
        members: {
          output:
            'Parses and validates the final reply. Invalid output rejects with `SdkOutputError`.',
          maxSteps: 'A whole number of model steps, at least 1.',
          maxCostUsd:
            'A dollar limit for the turn. Priced steps are required, else `SdkCostUnknownError`.',
          timeoutMs: 'A whole number of milliseconds.',
          stopWhen: 'Checked at a step boundary, after the step’s tools settle.',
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
      },
      {
        name: 'StopReason',
        summary: 'The string value of `EStopReason`.',
      },
      {
        name: 'ToolApproval',
        summary: 'Which tool calls may run. A record keys the answer by tool name.',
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
          'The named approval answers. `user-approval` pauses the turn and asks the operator.',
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
        summary: 'The final reply did not match the `output` schema.',
      },
      {
        name: 'SdkCostUnknownError',
        summary: '`maxCostUsd` was set, but a step reported no price.',
      },
      {
        name: 'SdkApprovalError',
        summary: 'An approval answer was stale: the call is no longer paused in this thread.',
      },
    ],
  },
  {
    title: 'Models',
    intro:
      'Pass an AI SDK model, or implement `ModelPort` to answer with your own transport. A function form lets you swap models between steps by changing your own state.',
    entries: [
      {
        name: 'ModelSource',
        summary: 'A model, or a function called before every model step.',
      },
      {
        name: 'ModelAnswer',
        summary: 'A Vercel AI SDK language model, or a `ModelPort` subclass.',
      },
      {
        name: 'ModelPort',
        summary:
          'Implement a model backend: subclass it with an `identity` and a `step` that returns a `ModelStepResult`.',
      },
      {
        name: 'ModelStepResult',
        summary: 'What one `ModelPort.step` returns.',
        members: {
          parts: 'The reply parts: text, reasoning and images.',
          toolCalls: 'The tool calls the model asked for.',
          finishReason: 'Why the model stopped.',
          usage: 'Tokens used by the step.',
        },
      },
      {
        name: 'EFinishReason',
        summary: 'Why a model step stopped.',
      },
      {
        name: 'ProviderIdentity',
        summary: 'The provider and model the SDK reports for a model port.',
      },
      {
        name: 'Assembled',
        summary: 'The messages and tool declarations the loop hands to a model step.',
      },
    ],
  },
]
