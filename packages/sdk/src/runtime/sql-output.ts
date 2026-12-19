import { eventBodySchema, toThreadId, type Event } from '@dltech/atlas-core'
import type { z } from 'zod'
import { FINAL_ANSWER_TOOL_NAME, SdkOutputError, validateOutput } from '../controls'
import { EAgentStatus, type LifecycleMark } from '../lifecycle'
import type { ObservableRuntime } from '../runtime'
import { coreEventsOf } from '../store-record'
import { statusOf } from '../thread-lifecycle'
import { RUNTIME_TABLE } from './schema'
import { isMissingRelation } from './sql-lifecycle'
import type { SqlQuery, SqlRuntimeDriver } from './sql-runtime'

const insert = `INSERT INTO ${RUNTIME_TABLE.output} (thread_id, run_id, seq) VALUES (?, ?, ?)`
const byRun = `SELECT e.body FROM ${RUNTIME_TABLE.output} o
  JOIN ${RUNTIME_TABLE.event} e ON e.thread_id = o.thread_id AND e.seq = o.seq
  WHERE o.thread_id = ? AND o.run_id = ?`

export const indexOutput = async (args: {
  tx: SqlQuery
  threadId: string
  mark: LifecycleMark
}): Promise<void> => {
  const { tx, threadId, mark } = args
  if (mark.status !== EAgentStatus.Completed || !mark.reply) return
  await tx.run(insert, [threadId, mark.reply.runId, mark.reply.seq])
}

const answerOf = (row: string): { value: unknown } | undefined => {
  const body = eventBodySchema.safeParse(JSON.parse(row))
  if (!body.success || body.data.type !== 'tool-result') return undefined
  if (body.data.name !== FINAL_ANSWER_TOOL_NAME || body.data.error !== undefined) return undefined
  return { value: body.data.output }
}

const storedAnswer = async (args: {
  driver: SqlRuntimeDriver
  threadId: string
  runId: string
}): Promise<unknown> => {
  const { driver, threadId, runId } = args
  try {
    const row = await driver.get<{ body: string }>(byRun, [threadId, runId])
    return row === undefined ? undefined : answerOf(row.body)?.value
  } catch (error) {
    if (isMissingRelation(error)) return undefined
    throw error
  }
}

type AnswerEvent = Extract<Event, { type: 'tool-result' }>

const answerEventOf = (events: readonly Event[]): AnswerEvent | undefined =>
  events.findLast(
    (event): event is AnswerEvent =>
      event.type === 'tool-result' &&
      event.name === FINAL_ANSWER_TOOL_NAME &&
      event.error === undefined,
  )

const validated = <T>(args: { schema: z.ZodType<T>; value: unknown }): T => {
  const checked = validateOutput({ schema: args.schema, value: args.value })
  if (!checked.ok) throw new SdkOutputError({ issues: checked.issues })
  return checked.output
}

export const outputReader =
  (args: {
    driver: SqlRuntimeDriver
    inspect: ObservableRuntime['inspect']
  }): ObservableRuntime['readOutput'] =>
  async ({ threadId, output, runId }) => {
    const { driver, inspect } = args
    if (runId !== undefined) {
      if (driver.exists && !(await driver.exists())) return undefined
      const value = await storedAnswer({ driver, threadId, runId })
      if (value !== undefined) return validated({ schema: output, value })
    }
    const snapshot = await inspect(threadId)
    if (snapshot.live || snapshot.pendingInputs) return undefined
    if (snapshot.mark) {
      if (
        runId !== undefined ||
        snapshot.mark.status !== EAgentStatus.Completed ||
        !snapshot.mark.reply
      )
        return undefined
      const value = await storedAnswer({ driver, threadId, runId: snapshot.mark.reply.runId })
      return value === undefined ? undefined : validated({ schema: output, value })
    }
    const status = statusOf({ threadId: toThreadId(threadId), snapshot }).status
    const readable =
      status === EAgentStatus.Completed ||
      status === EAgentStatus.Idle ||
      status === EAgentStatus.Recoverable
    if (!readable) return undefined
    const answer = answerEventOf(coreEventsOf(snapshot.events))
    if (answer === undefined || (runId !== undefined && answer.runId !== runId)) return undefined
    return validated({ schema: output, value: answer.output })
  }
