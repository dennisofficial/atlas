import { type RecordEvent, type ThreadId } from '@dltech/atlas-core'
import type { z } from 'zod'

import { EventHub } from './events'
import { SdkIntake } from './intake'
import { laneDraftOf } from './lanes'
import { lastAssistantText } from './last-text'
import { redactedStoredRows } from './redact-drafts'
import { recordLogOf } from './record-log'
import type { SdkRecord } from './store-record'
import type { SandboxSession } from './sandbox/types'
import type { TurnDriver } from './turn-driver'
import type { Agent, CreateAgentOptions } from './types'

const HISTORY_PAGE = 1000

export const agentOf = <T>(args: {
  options: CreateAgentOptions<T>
  record: SdkRecord
  recordSchema: z.ZodType<RecordEvent>
  threadId: ThreadId
  driver: TurnDriver<T>
  intake: SdkIntake
  hub: EventHub
  sandbox: SandboxSession | undefined
}): Agent<T> => {
  const { options, record, threadId, sandbox, driver, hub, intake, recordSchema } = args
  const allRows = async (): Promise<readonly unknown[]> =>
    options.runtime ? options.runtime.load(threadId) : record.rows(threadId)
  const loadAfterAll = async (runtime: NonNullable<typeof options.runtime>, after: number) => {
    const rows: unknown[] = []
    let cursor = after
    for (;;) {
      const page = await runtime.loadAfter?.(threadId, cursor, HISTORY_PAGE)
      if (page === undefined) return rows
      rows.push(...page)
      const last = page.at(-1) as { seq?: unknown } | undefined
      if (page.length < HISTORY_PAGE || typeof last?.seq !== 'number' || last.seq <= cursor)
        return rows
      cursor = last.seq
    }
  }
  const history = async (historyOptions?: { after?: number | undefined }) => {
    const after = historyOptions?.after ?? 0
    const paged = options.runtime?.loadAfter !== undefined && after > 0
    const loaded =
      paged && options.runtime !== undefined
        ? await loadAfterAll(options.runtime, after)
        : await allRows()
    const events = paged
      ? loaded
      : after === 0
        ? loaded
        : loaded.filter((event) => {
            const seq = (event as { seq?: unknown }).seq
            return typeof seq === 'number' && seq > after
          })
    const first = events[0]
    const chained =
      after > 0 &&
      first !== undefined &&
      typeof (first as { prevHash?: unknown }).prevHash !== 'string'
        ? recordLogOf({ schema: recordSchema, events: await allRows() }).filter(
            (row) => row.seq > after,
          )
        : recordLogOf({ schema: recordSchema, events, after })
    return redactedStoredRows({ rows: chained, redact: options.redact })
  }
  return {
    threadId,
    status: () => driver.status(),
    snapshot: async () => {
      const { events, status } = await driver.snapshot()
      return {
        status,
        rows: redactedStoredRows({
          rows: recordLogOf({ schema: recordSchema, events }),
          redact: options.redact,
        }),
      }
    },
    pause: () => driver.pause(),
    stop: async () => {
      const status = await driver.stop()
      await sandbox?.end('completed')
      return status
    },
    close: async () => {
      const status = await driver.stop()
      await sandbox?.close()
      return status
    },
    send: (input) => driver.send(input),
    enqueue: (input, enqueueOptions) => intake.post(laneDraftOf(input), enqueueOptions),
    resume: () => driver.resume(),
    respondToApproval: (answer) => driver.respondToApproval(answer),
    interrupt: () => driver.interrupt(),
    on: (kind, listener) => hub.on(kind, listener),
    events: () => hub.events(),
    history,
    lastText: async () => lastAssistantText(await history()),
    ...(options.redact === undefined ? {} : { redact: options.redact }),
    ...(options.runtime === undefined ? {} : { runtime: options.runtime }),
  }
}
