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
  const history = async () => {
    const events = options.runtime
      ? await options.runtime.load(threadId)
      : await record.rows(threadId)
    return redactedStoredRows({
      rows: recordLogOf({ schema: recordSchema, events }),
      redact: options.redact,
    })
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
