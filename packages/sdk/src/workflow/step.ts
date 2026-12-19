import type { TurnResult } from '../types'
import type { AgentTurnJob, WorkflowTurn } from './types'

const callIdOf = (result: TurnResult): string | undefined =>
  'callId' in result && result.callId !== undefined ? result.callId : undefined

const reasonOf = (result: TurnResult): string | undefined =>
  'reason' in result && result.reason !== undefined ? result.reason : undefined

const messageOf = (result: TurnResult): string | undefined =>
  'message' in result && result.message !== undefined ? result.message : undefined

const turnOf = (result: TurnResult): WorkflowTurn => {
  const callId = callIdOf(result)
  const reason = reasonOf(result)
  const message = messageOf(result)
  return {
    status: result.status,
    ...(result.text === undefined ? {} : { text: result.text }),
    ...(result.output === undefined ? {} : { output: result.output }),
    ...(result.spend === undefined ? {} : { spend: result.spend }),
    ...(callId === undefined ? {} : { callId }),
    ...(reason === undefined ? {} : { reason }),
    ...(message === undefined ? {} : { message }),
  }
}

/** Runs one Atlas turn in Node and returns it in a shape the workflow persists. */
export async function runAgentTurnStep(job: AgentTurnJob): Promise<WorkflowTurn> {
  'use step'

  const agent = await job.createAgent()
  if (job.answer !== undefined) return turnOf(await agent.respondToApproval(job.answer))
  if (job.input !== undefined) {
    await agent.enqueue(
      job.input,
      job.idempotencyKey === undefined ? undefined : { idempotencyKey: job.idempotencyKey },
    )
  }
  return turnOf(await agent.resume())
}
