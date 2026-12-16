import { toThreadId } from '@dltech/atlas-core'
import { parseOutput } from '../controls'
import { finalReply } from '../last-text'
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

const storedText = async (args: { driver: SqlRuntimeDriver; threadId: string; runId: string }) => {
  const { driver, threadId, runId } = args
  try {
    const row = await driver.get<{ body: string }>(byRun, [threadId, runId])
    if (!row) return undefined
    return finalReply({ events: coreEventsOf([JSON.parse(row.body)]), runId })?.text
  } catch (error) {
    if (isMissingRelation(error)) return undefined
    throw error
  }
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
      const text = await storedText({ driver, threadId, runId })
      if (text !== undefined) return parseOutput(output, text)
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
      const text = await storedText({ driver, threadId, runId: snapshot.mark.reply.runId })
      return text === undefined ? undefined : parseOutput(output, text)
    }
    const status = statusOf({ threadId: toThreadId(threadId), snapshot })
    if (status.status !== EAgentStatus.Completed) return undefined
    const events = coreEventsOf(snapshot.events)
    const last = events.at(-1)
    if (last?.type !== 'assistant-said' || (runId !== undefined && last.runId !== runId))
      return undefined
    const reply = finalReply({ events: [last], runId: last.runId })
    return reply && parseOutput(output, reply.text)
  }
