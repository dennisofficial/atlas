import { createHook, getWorkflowMetadata } from 'workflow'

import { driveAgentWorkflow } from './drive'
import { runAgentTurnStep } from './step'
import { agentInputToken } from './tokens'

import type {
  AgentWorkflowOptions,
  AgentWorkflowResult,
  WorkflowApproval,
  WorkflowInput,
} from './types'

export const approvalOf = (args: {
  payload: WorkflowApproval
  callId: string
}): WorkflowApproval => {
  if (args.payload.callId !== undefined && args.payload.callId !== args.callId) {
    throw new Error(
      `The approval payload names call ${args.payload.callId}, but call ${args.callId} is waiting`,
    )
  }
  if (typeof args.payload.approved !== 'boolean') {
    throw new Error(`An approval payload needs a boolean "approved"; call ${args.callId} waits`)
  }
  return { approved: args.payload.approved }
}

const workflowRunId = (): string => {
  try {
    return getWorkflowMetadata().workflowRunId
  } catch {
    return crypto.randomUUID()
  }
}

/**
 * Runs an agent on the Workflow SDK. Every turn is one durable step; a paused approval parks the
 * run on a hook until its token is resumed.
 */
export async function agentWorkflow(options: AgentWorkflowOptions): Promise<AgentWorkflowResult> {
  'use workflow'

  const inputHook =
    options.waitForInput === true
      ? createHook<WorkflowInput>({ token: agentInputToken(options.threadId) })
      : undefined
  const inputs = inputHook?.[Symbol.asyncIterator]()

  return driveAgentWorkflow({
    options,
    runId: workflowRunId(),
    ports: {
      runTurn: (job) => runAgentTurnStep(job),
      waitForApproval: async ({ token, callId }) => {
        const payload = await createHook<WorkflowApproval>({ token })
        return approvalOf({ payload, callId })
      },
      waitForInput: async () => {
        if (inputs === undefined) throw new Error('waitForInput is off for this run')
        const next = await inputs.next()
        if (next.done === true) throw new Error('The input hook closed')
        return next.value
      },
    },
  })
}
