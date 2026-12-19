import { ETurnStatus } from '@dltech/atlas-agent'

import { EAgentStatus } from '../lifecycle'
import type { Agent } from '../types'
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

const planOf = (job: AgentTurnJob): string =>
  JSON.stringify({
    threadId: job.threadId,
    input: job.input ?? null,
    idempotencyKey: job.idempotencyKey ?? null,
    answer: job.answer ?? null,
  })

const committedSeq = async (agent: Agent<unknown>): Promise<number> => {
  const rows = await agent.history().catch(() => [])
  return rows.reduce((high, row) => Math.max(high, row.seq), 0)
}

const settledTurnOf = async (agent: Agent<unknown>): Promise<WorkflowTurn | undefined> => {
  const status = await agent.status()
  switch (status.status) {
    case EAgentStatus.Completed:
      return { status: ETurnStatus.Completed, text: await agent.lastText() }
    case EAgentStatus.AwaitingApproval:
      return {
        status: ETurnStatus.Paused,
        ...(status.callId === undefined ? {} : { callId: status.callId }),
      }
    case EAgentStatus.Failed:
      return { status: ETurnStatus.Failed }
    case EAgentStatus.Paused:
      return { status: ETurnStatus.Paused }
    case EAgentStatus.Cancelled:
      return { status: ETurnStatus.Interrupted }
    default:
      return undefined
  }
}

const recoveredTurn = async (args: {
  agent: Agent<unknown>
  fromSeq: number
}): Promise<WorkflowTurn | undefined> => {
  const committed = await committedSeq(args.agent)
  if (committed <= args.fromSeq) return undefined
  return settledTurnOf(args.agent)
}

const runTurn = async (args: {
  agent: Agent<unknown>
  job: AgentTurnJob
}): Promise<WorkflowTurn> => {
  const { agent, job } = args
  if (job.answer !== undefined) return turnOf(await agent.respondToApproval(job.answer))
  if (job.input !== undefined) {
    const key = job.idempotencyKey ?? job.jobId
    await agent.enqueue(job.input, key === undefined ? undefined : { idempotencyKey: key })
  }
  return turnOf(await agent.resume())
}

/**
 * Runs one Atlas turn in Node and returns it in a shape the workflow persists. A retry of the same
 * `jobId` returns the recorded result instead of running the turn again.
 */
export async function runAgentTurnStep(job: AgentTurnJob): Promise<WorkflowTurn> {
  'use step'

  const agent = await job.createAgent()
  const ledger = agent.runtime?.jobs
  if (job.jobId === undefined || ledger === undefined) return await runTurn({ agent, job })

  const record = await ledger.begin({
    jobId: job.jobId,
    plan: planOf(job),
    fromSeq: await committedSeq(agent),
  })
  if (record.result !== undefined) return record.result as WorkflowTurn

  const turn =
    (await recoveredTurn({ agent, fromSeq: record.fromSeq })) ?? (await runTurn({ agent, job }))
  await ledger.settle({ jobId: job.jobId, result: turn })
  return turn
}
