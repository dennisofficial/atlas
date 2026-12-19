import type { ApprovalAnswer } from '../approvals'
import { agentApprovalToken, agentInputToken } from './tokens'
import type {
  AgentWorkflowOptions,
  AgentWorkflowPorts,
  AgentWorkflowResult,
  WorkflowTurn,
} from './types'

const DEFAULT_MAX_TURNS = 1_000

const resultOf = (args: {
  turns: readonly WorkflowTurn[]
  last: WorkflowTurn
}): AgentWorkflowResult => ({
  status: args.last.status,
  ...(args.last.text === undefined ? {} : { text: args.last.text }),
  turns: args.turns,
})

/** Runs turns until the thread settles, answering each approval through its hook. */
export const driveAgentWorkflow = async (args: {
  options: AgentWorkflowOptions
  ports: AgentWorkflowPorts
}): Promise<AgentWorkflowResult> => {
  const { options, ports } = args
  const maxTurns = options.maxTurns ?? DEFAULT_MAX_TURNS
  const turns: WorkflowTurn[] = []
  let input = options.input
  let idempotencyKey = options.idempotencyKey
  let answer: ApprovalAnswer | undefined

  for (;;) {
    if (turns.length >= maxTurns) {
      throw new Error(`agentWorkflow for thread ${options.threadId} reached maxTurns (${maxTurns})`)
    }

    const turn = await ports.runTurn({
      createAgent: options.createAgent,
      threadId: options.threadId,
      ...(input === undefined ? {} : { input }),
      ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
      ...(answer === undefined ? {} : { answer }),
    })
    turns.push(turn)
    input = undefined
    idempotencyKey = undefined
    answer = undefined

    if (turn.status === 'paused' && turn.callId !== undefined) {
      const approval = await ports.waitForApproval({
        token: agentApprovalToken({ threadId: options.threadId, callId: turn.callId }),
        callId: turn.callId,
        reason: turn.reason ?? '',
      })
      answer = { callId: turn.callId, approved: approval.approved }
      continue
    }

    if (turn.status === 'completed' && options.waitForInput === true) {
      const next = await ports.waitForInput({ token: agentInputToken(options.threadId) })
      input = next.input
      idempotencyKey = next.idempotencyKey
      continue
    }

    return resultOf({ turns, last: turn })
  }
}
