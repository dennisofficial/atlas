import type { ReferenceGroupProse } from './reference-prose-types'

export const workflowGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Workflow SDK',
    intro:
      'Run the agent on the Workflow SDK from `@byatlas/agent-sdk/workflow`. It needs `workflow@5`, an optional peer, and the Workflow build step. One turn is one durable step.',
    entries: [
      {
        name: 'agentWorkflow',
        summary:
          'The `"use workflow"` function `startAgentWorkflow` starts. It runs turns until the thread settles, parks on a hook for each approval and, with `waitForInput`, on the input hook. Each turn step has a job id from the run id and its index, so a retried step returns the result the runtime recorded.',
        members: {
          options: 'The thread, the agent factory and the loop limits. See `AgentWorkflowOptions`.',
        },
        exampleFile: 'workflow',
      },
      {
        name: 'startAgentWorkflow',
        summary: 'Starts one run from a route handler and resolves with its id.',
        members: {
          options: 'The same options `agentWorkflow` takes.',
        },
      },
      {
        name: 'agentApprovalToken',
        summary: 'The hook token a parked approval waits on, rebuilt from the thread and the call.',
        members: {
          args: 'The thread and the call that name the hook.',
        },
      },
      {
        name: 'agentInputToken',
        summary: 'The hook token a run created with `waitForInput` waits on for its next message.',
        members: {
          threadId: 'The thread that names the hook.',
        },
      },
      {
        name: 'sendAgentApproval',
        summary:
          'Answers a parked approval by resuming its hook. The token comes from `agentApprovalToken`.',
        members: {
          args: 'The thread, the call and the answer. It resumes the approval hook.',
        },
      },
      {
        name: 'sendAgentInput',
        summary:
          'Writes a message to the runtime inbox and wakes a run that waits on the input hook with a bare `WorkflowInput`. The woken step reads the inbox, so the message is written once. A run that is still working reads it at its next step boundary.',
        members: {
          args: 'The runtime, the thread and the message. The runtime needs `features.idempotencyKey` for a keyed send.',
        },
      },
      {
        name: 'AgentWorkflowOptions',
        summary: 'The arguments one Workflow run takes.',
        members: {
          threadId: 'The durable thread the factory builds its agent for.',
          createAgent:
            "The factory that builds the agent inside the step. Mark it with `'use step'`.",
          input: 'A message to enqueue before the first turn.',
          idempotencyKey: 'Makes a repeated `input` a no-op.',
          waitForInput:
            'Keep the run alive after a turn and wait on the input hook. Off by default.',
          maxTurns:
            'Fails the run after this many turns. Defaults to 1000, so a long-lived `waitForInput` run sets its own.',
        },
      },
      {
        name: 'AgentWorkflowResult',
        summary: 'What a finished run returns.',
        members: {
          status: 'The last turn’s status. Compare it with `ETurnStatus`.',
          text: 'The last turn’s assistant text, when it produced one.',
          turns: 'Every turn the run drove, in order.',
        },
      },
      {
        name: 'WorkflowAgentFactory',
        summary:
          "Returns an agent. Mark the factory with `'use step'` so the Workflow compiler runs it inside the step.",
      },
      {
        name: 'WorkflowTurn',
        summary: 'One turn in a shape a Workflow step persists.',
        members: {
          status: 'The turn status.',
          text: 'The assistant text, when the turn produced one.',
          output: 'The validated final reply, when the agent has an `output` schema.',
          callId: 'The call that waits for approval, on a paused turn.',
          reason: 'Why the call waits.',
          message: 'The failure message, on a failed turn.',
          spend: 'The turn’s cost, when the model reports usage.',
        },
      },
      {
        name: 'WorkflowApproval',
        summary: 'The payload that answers an approval hook.',
        members: {
          approved: '`true` runs the call, `false` denies it.',
          callId: 'Optional. When present it must name the paused call.',
        },
      },
      {
        name: 'WorkflowInput',
        summary:
          'The payload that wakes a run created with `waitForInput`. It names the thread; the message itself is already in the runtime inbox.',
        members: {
          threadId: 'The thread that received the message.',
        },
      },
    ],
  },
]
