import { modelGroups } from './reference-prose-models'
import type { ReferenceGroupProse } from './reference-prose-types'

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
          failure:
            'Why the last turn failed, when the status is `failed`: the kind and the message the model call or tool produced.',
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
          modelTimeoutMs:
            'Aborts one model call after this many whole milliseconds. No per-call limit when omitted; the turn fails with `SdkModelTimeoutError`.',
          toolTimeoutMs:
            'Aborts one tool call’s signal after this many whole milliseconds. A tool that ignores its signal still finishes.',
          toolTimeouts:
            'Per-tool call timeouts, keyed by tool name. A named timeout wins over `toolTimeoutMs`.',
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
        name: 'EActivityKind',
        summary: 'The phase the agent reports through `onActivity`.',
        members: {
          Model: 'A model call is running.',
          Tool: 'One tool call is running; `AgentActivity.tool` names it.',
        },
      },
      {
        name: 'AgentActivity',
        summary: 'What `onActivity` receives when a model call or a tool call starts.',
        members: {
          kind: 'The phase, an `EActivityKind`.',
          tool: 'The tool name, when the phase is a tool call.',
        },
      },
      {
        name: 'ActivityListener',
        summary: 'The callback `onActivity` takes: one `AgentActivity` per phase that starts.',
      },
      {
        name: 'SdkModelTimeoutError',
        summary: 'One model call ran past `modelTimeoutMs` and was aborted.',
        members: {
          timeoutMs: 'The limit that the call exceeded.',
          spend: 'The spend of the turn so far.',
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
          spend: 'The spend of the turn so far.',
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
          spend: 'The spend of the turn so far.',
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
