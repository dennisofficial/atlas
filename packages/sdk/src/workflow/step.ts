import { ETurnStatus } from '@dltech/atlas-agent'
import { EFinishReason, type RecordEvent } from '@dltech/atlas-core'

import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import { EAgentStatus } from '../lifecycle'
import { lastAssistantText } from '../last-text'
import type { Agent } from '../types'
import type { TurnResult } from '../types'
import type { JobRecord } from '../runtime'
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
  job: AgentTurnJob
  record: JobRecord
}): Promise<WorkflowTurn | undefined> => {
  const rows = await args.agent.history().catch(() => [])
  const after = rows.filter((row) => row.seq > args.record.fromSeq)
  const found = startOfJob({ rows: after, job: args.job, record: args.record })
  if (found !== undefined) return rebuiltSpan({ rows: after, agent: args.agent, start: found.seq })
  if (args.job.input !== undefined || args.job.answer !== undefined) return undefined
  if (args.record.inboxThrough !== undefined) return undefined
  const first = after[0]
  if (first === undefined) return undefined
  return rebuiltSpan({ rows: after, agent: args.agent, start: first.seq })
}

const rebuiltSpan = async (args: {
  rows: readonly RecordEvent[]
  agent: Agent<unknown>
  start: number
}): Promise<WorkflowTurn | undefined> => {
  const from = args.rows.findIndex((row) => row.seq === args.start)
  const next = args.rows.findIndex(
    (row, at) => at > from && (row.type === 'user-said' || row.type === 'approval-answered'),
  )
  if (next < 0) return settledTurnOf(args.agent)
  return rebuiltTurnOf(args.rows.slice(from, next))
}

const startOfJob = (args: {
  rows: readonly RecordEvent[]
  job: AgentTurnJob
  record: JobRecord
}): RecordEvent | undefined => {
  if (args.job.answer !== undefined) {
    const callId = args.job.answer.callId
    return args.rows.findLast((row) => row.type === 'approval-answered' && row.callId === callId)
  }
  const inboxThrough = args.record.inboxThrough
  if (inboxThrough !== undefined)
    return args.rows.findLast((row) => 'inboxId' in row && row.inboxId === inboxThrough)
  if (args.job.jobId === undefined) return undefined
  const jobId = args.job.jobId
  return args.rows.findLast((row) => row.type === 'user-said' && row.requestId === jobId)
}

const rebuiltTurnOf = (rows: readonly RecordEvent[]): WorkflowTurn | undefined => {
  const last = rows.at(-1)
  if (last === undefined) return undefined
  const text = lastAssistantText(rows)
  const withText: WorkflowTurn = {
    status: ETurnStatus.Completed,
    ...(text === undefined ? {} : { text }),
  }
  if (last.type === 'assistant-said') {
    if (last.interrupted === true || last.stopped === true)
      return { status: ETurnStatus.Interrupted }
    return last.finish === EFinishReason.ToolCalls ? undefined : withText
  }
  if (last.type === 'tool-result') {
    if (last.interrupted === true) return { status: ETurnStatus.Interrupted }
    return last.name === FINAL_ANSWER_TOOL_NAME && last.error === undefined ? withText : undefined
  }
  if (last.type === 'approval-requested') return { status: ETurnStatus.Paused, callId: last.callId }
  if (last.type === 'tool-parked') return { status: ETurnStatus.Paused }
  return undefined
}

const pendingThroughOf = async (args: {
  agent: Agent<unknown>
  job: AgentTurnJob
}): Promise<number | undefined> => {
  if (args.job.input !== undefined || args.job.answer !== undefined) return undefined
  const runtime = args.agent.runtime
  if (runtime?.inspect === undefined) return undefined
  const threadId = args.agent.threadId ?? args.job.threadId
  const snapshot = await runtime.inspect(threadId).catch(() => undefined)
  return snapshot?.lastPendingId
}

const runTurn = async (args: {
  agent: Agent<unknown>
  job: AgentTurnJob
}): Promise<WorkflowTurn> => {
  const { agent, job } = args
  if (job.answer !== undefined) return turnOf(await agent.respondToApproval(job.answer))
  if (job.input !== undefined) {
    const key = job.idempotencyKey ?? job.jobId
    const input =
      job.jobId === undefined
        ? job.input
        : typeof job.input === 'string'
          ? { text: job.input, requestId: job.jobId }
          : { ...job.input, requestId: job.jobId }
    await agent.enqueue(input, key === undefined ? undefined : { idempotencyKey: key })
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

  const inboxThrough = await pendingThroughOf({ agent, job })
  const record = await ledger.begin({
    jobId: job.jobId,
    plan: planOf(job),
    fromSeq: await committedSeq(agent),
    ...(inboxThrough === undefined ? {} : { inboxThrough }),
  })
  if (record.result !== undefined) return record.result as WorkflowTurn

  const turn = (await recoveredTurn({ agent, job, record })) ?? (await runTurn({ agent, job }))
  await ledger.settle({ jobId: job.jobId, result: turn })
  return turn
}
