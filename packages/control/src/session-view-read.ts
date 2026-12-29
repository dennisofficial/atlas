import {
  queuedSinceOfInbox,
  type PluginViewFold,
  type SessionStatus,
  type SessionViewState,
  type SessionViewValue,
  type RecordEvent,
} from '@dltech/atlas-core'
import type {
  SessionMcpTask,
  SessionStatusOutput,
  SessionSubscription,
} from '@dltech/atlas-protocol'

import type { z } from 'zod'

import { UnknownThreadError } from './errors'
import type { LeaseOps } from './lease-ops'
import { liveViewIn } from './live-view'
import type { ControlStorePort, ControlTx } from './port'
import { runningCommandsIn } from './command-rows'
import { trackedPullRequestsOf, type ControlPullRequest } from './session-pull-requests'
import { statusOutputOf } from './session-status-output'
import { ensureSessionViewIn, usableState } from './session-view-ops'
import { listSubscriptionsIn } from './subscription-ops'
import { mcpTasksOf } from './mcp-task-ops'

export type ControlSessionViewValue = Omit<SessionViewValue, 'status' | 'pullRequests'> & {
  status: SessionStatusOutput
  pullRequests: ControlPullRequest[]
  subscriptions: SessionSubscription[]
  mcpTasks: SessionMcpTask[]
}

export type SessionViewRead = { at: number; value: ControlSessionViewValue }

export const currentViewIn = async (args: {
  tx: ControlTx
  sessionId: string
  threadId: string
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<SessionViewState> => {
  const { tx, sessionId, threadId } = args
  const row = await tx.readThread(threadId)
  if (row === undefined) throw new UnknownThreadError(threadId)
  const state = usableState({
    view: await tx.readSessionView(sessionId),
    pluginViews: args.pluginViews,
  })
  if (state !== undefined && state.at === row.headSeq) return state
  await tx.lockThread(threadId)
  return (await ensureSessionViewIn(args)).state
}

export const readSessionViewIn = async (args: {
  tx: ControlTx
  leases: LeaseOps
  sessionId: string
  threadId: string
  clock?: (() => string) | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<SessionViewRead | undefined> => {
  const { tx, sessionId, threadId } = args
  const read = await tx.readThreadWithClock(threadId)
  if (read === undefined) throw new UnknownThreadError(threadId)
  const state = usableState({
    view: await tx.readSessionView(sessionId),
    pluginViews: args.pluginViews,
  })
  if (state === undefined || state.at !== read.thread.headSeq) return undefined
  const inbox = await tx.firstUnconsumedMessages({ sessionIds: [sessionId] })
  const live = await liveViewIn({
    tx,
    leases: args.leases,
    sessionId,
    threadId,
    state,
    now: args.clock?.() ?? read.now,
    queuedSince: queuedSinceOfInbox(inbox),
    eventSchema: args.eventSchema,
  })
  const mcpTasks = await mcpTasksOf({ tx, sessionId })
  return {
    at: state.at,
    value: {
      ...live.value,
      status: statusOutputOf({
        live,
        pending: state.pending,
        inbox,
        running: await runningCommandsIn({
          tx,
          sessionId,
          threadId,
          eventSchema: args.eventSchema,
        }),
        session: await tx.readSession({ sessionId }),
        openLink: mcpTasks.some((task) => task.links !== undefined),
      }),
      pullRequests: await trackedPullRequestsOf({ tx, sessionId }),
      subscriptions: await listSubscriptionsIn({ tx, sessionId }),
      mcpTasks,
    },
  }
}

export type SessionBusyRead = {
  at: number
  status: SessionStatus
  setupRunning: boolean
  pluginViews: Readonly<Record<string, unknown>>
}

export const readSessionBusyIn = async (args: {
  tx: ControlTx
  leases: LeaseOps
  sessionId: string
  threadId: string
  clock?: (() => string) | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<SessionBusyRead | undefined> => {
  const { tx, sessionId, threadId } = args
  const read = await tx.readThreadWithClock(threadId)
  if (read === undefined) throw new UnknownThreadError(threadId)
  const state = usableState({
    view: await tx.readSessionView(sessionId),
    pluginViews: args.pluginViews,
  })
  if (state === undefined || state.at !== read.thread.headSeq) return undefined
  const live = await liveViewIn({
    tx,
    leases: args.leases,
    sessionId,
    threadId,
    state,
    now: args.clock?.() ?? read.now,
  })
  return {
    at: state.at,
    status: live.value.status,
    setupRunning: live.setupRunning,
    pluginViews: live.value.pluginViews,
  }
}

const VIEW_READ_ATTEMPTS = 5

type CatchUpArgs<T> = {
  store: ControlStorePort
  sessionId: string
  threadId: string
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
  readIn: (tx: ControlTx) => Promise<T | undefined>
}

const withCatchUp = async <T>(args: CatchUpArgs<T>): Promise<T> => {
  const { store, sessionId, threadId } = args
  for (let attempt = 0; attempt < VIEW_READ_ATTEMPTS; attempt += 1) {
    const read = await store.transact(async (tx) => {
      await tx.useSnapshot()
      return args.readIn(tx)
    })
    if (read !== undefined) return read
    await store.transact(async (tx) => {
      if ((await tx.lockThread(threadId)) === undefined) throw new UnknownThreadError(threadId)
      await ensureSessionViewIn({
        tx,
        sessionId,
        threadId,
        eventSchema: args.eventSchema,
        pluginViews: args.pluginViews,
      })
    })
  }
  throw new Error(`session view of ${sessionId} kept changing under the read`)
}

export const readSessionViewWithCatchUp = (args: {
  store: ControlStorePort
  leases: LeaseOps
  clock?: (() => string) | undefined
  sessionId: string
  threadId: string
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<SessionViewRead> =>
  withCatchUp({
    ...args,
    readIn: async (tx) =>
      readSessionViewIn({
        tx,
        leases: args.leases,
        sessionId: args.sessionId,
        threadId: args.threadId,
        clock: args.clock,
        eventSchema: args.eventSchema,
        pluginViews: args.pluginViews,
      }),
  })

export const readSessionBusyWithCatchUp = (args: {
  store: ControlStorePort
  leases: LeaseOps
  clock?: (() => string) | undefined
  sessionId: string
  threadId: string
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<SessionBusyRead> =>
  withCatchUp({
    ...args,
    readIn: async (tx) =>
      readSessionBusyIn({
        tx,
        leases: args.leases,
        sessionId: args.sessionId,
        threadId: args.threadId,
        clock: args.clock,
        pluginViews: args.pluginViews,
      }),
  })
