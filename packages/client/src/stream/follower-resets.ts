import { visibleWithin, type RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'
import { EStreamResetReason, type StreamServerMessage } from '@dltech/atlas-protocol'

import type { FollowedState } from './follower-state'
import type { FollowerLogWriter } from './follower-writer'
import { basedStateOf, resetStateOf } from './session-base'
import type { SessionLog } from './session-log'
import { cachedBelowOf } from './session-log-restore'

export type CacheCursor = {
  logHasEvents: boolean
  completeFrom: number | undefined
  keepOnBase: boolean
}

type ResetMessage = Extract<StreamServerMessage, { type: 'reset' }>
type BaseMessage = Extract<StreamServerMessage, { type: 'base' }>

export type FollowerResets = {
  handleReset(message: ResetMessage): void
  handleBase(message: BaseMessage): void
}

export const createFollowerResets = (args: {
  sessionId: string
  log: SessionLog
  cache: CacheCursor
  eventSchema?: z.ZodType<RecordEvent> | undefined
  innerOf: () => FollowedState
  commit: (next: FollowedState) => void
  prepend: (visible: readonly RecordEvent[]) => void
  writer: Pick<FollowerLogWriter, 'drop' | 'checkpoint'>
  onUnreadableBase(): void
  onTailUnsupported?: (() => void) | undefined
}): FollowerResets => {
  const { cache, writer } = args
  let generation = 0

  const dropLog = (): void => {
    writer.drop()
    cache.logHasEvents = false
    cache.completeFrom = undefined
    cache.keepOnBase = false
  }

  const handleReset = (message: ResetMessage): void => {
    generation += 1
    if (message.reason === EStreamResetReason.TooFarBehind) {
      cache.keepOnBase = true
      cache.completeFrom = message.tailFrom
      args.commit({ ...args.innerOf(), live: false, fromCache: false })
      return
    }
    dropLog()
    args.commit(resetStateOf(args.innerOf()))
  }

  const paintCached = async (): Promise<void> => {
    const seen = generation
    const inner = args.innerOf()
    const cached = await cachedBelowOf({
      log: args.log,
      sessionId: args.sessionId,
      toSeq: inner.window.cursor?.seq ?? 0,
      visibility: inner.window.visibility,
    })
    if (seen !== generation) return
    const visible = visibleWithin({ state: args.innerOf().window.visibility, events: cached })
    if (visible.length > 0) args.prepend(visible)
  }

  const handleBase = (message: BaseMessage): void => {
    generation += 1
    const keep = cache.keepOnBase
    cache.keepOnBase = false
    const next = basedStateOf({ inner: args.innerOf(), message, eventSchema: args.eventSchema })
    if (next === undefined) {
      args.onUnreadableBase()
      console.warn(`session ${args.sessionId}: unreadable tail base, replaying the log`)
      dropLog()
      args.commit(resetStateOf(args.innerOf()))
      args.onTailUnsupported?.()
      return
    }
    if (!keep && cache.logHasEvents) dropLog()
    cache.logHasEvents = keep
    cache.completeFrom = message.cursor.seq + 1
    args.commit(next)
    writer.checkpoint()
    if (keep) void paintCached()
  }

  return { handleReset, handleBase }
}
