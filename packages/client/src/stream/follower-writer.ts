import type { PluginViewFold } from '@dltech/atlas-core'

import type { SessionLog } from './session-log'
import { createSessionLogWriter, type SessionLogWriter } from './session-log-writer'
import type { SessionWindow } from './session-window'
import type { StreamScheduler, WriteFailureTally } from './stream-ports'

const SAVE_INTERVAL_MS = 1_000

export type FollowerLogWriter = Pick<SessionLogWriter, 'append' | 'drop' | 'takeHealth'> & {
  saveThrottled(): void
  checkpoint(): void
}

export const createFollowerLogWriter = (args: {
  log: SessionLog
  sessionId: string
  scheduler: StreamScheduler
  windowOf: () => SessionWindow
  completeFromOf: () => number
  writeFailures?: WriteFailureTally | undefined
  views?: readonly PluginViewFold[] | undefined
}): FollowerLogWriter => {
  const { scheduler } = args
  const writer = createSessionLogWriter({
    log: args.log,
    sessionId: args.sessionId,
    writeFailures: args.writeFailures,
    views: args.views,
  })
  let lastSavedAt: number | undefined
  let saveTimer: unknown

  const save = (): void => {
    saveTimer = undefined
    lastSavedAt = scheduler.now()
    writer.save({ window: args.windowOf(), completeFrom: args.completeFromOf() })
  }

  const saveThrottled = (): void => {
    if (saveTimer !== undefined) return
    const wait = lastSavedAt === undefined ? 0 : lastSavedAt + SAVE_INTERVAL_MS - scheduler.now()
    if (wait <= 0) {
      save()
      return
    }
    saveTimer = scheduler.setTimeout(save, wait)
  }

  const checkpoint = (): void => {
    if (saveTimer !== undefined) scheduler.clearTimeout(saveTimer)
    save()
  }

  return {
    append: writer.append,
    drop: writer.drop,
    takeHealth: writer.takeHealth,
    saveThrottled,
    checkpoint,
  }
}
