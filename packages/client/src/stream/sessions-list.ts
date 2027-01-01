import type { StreamServerMessage, StreamSessionRow } from '@dltech/atlas-protocol'

import type { ListRetry } from './list-retry'

export type BacklogListener = (projectId: string | undefined) => void

export type RoutinesListener = (projectId: string | undefined) => void

export type FollowedSessionList = {
  getSnapshot(): readonly StreamSessionRow[] | undefined
  subscribe(listener: () => void): () => void
  subscribeProjectsChanged?(listener: () => void): () => void
  subscribeBacklogChanged?(listener: BacklogListener): () => void
  subscribeRoutinesChanged?(listener: RoutinesListener): () => void
  close(): void
}

export type SessionsListMessage = Extract<
  StreamServerMessage,
  {
    type:
      | 'snapshot'
      | 'upsert'
      | 'remove'
      | 'projects-changed'
      | 'backlog-changed'
      | 'routines-changed'
  }
>

export type SessionsList = {
  handleMessage(message: SessionsListMessage): void
  view: Omit<FollowedSessionList, 'close'>
}

export type SessionsListFrameArgs = {
  list: SessionsList
  retry: ListRetry
  stop(): void
}

const isSessionsListMessage = (frame: StreamServerMessage): frame is SessionsListMessage =>
  frame.type === 'snapshot' ||
  frame.type === 'upsert' ||
  frame.type === 'remove' ||
  frame.type === 'projects-changed' ||
  frame.type === 'backlog-changed' ||
  frame.type === 'routines-changed'

export const sessionsListFrameHandler =
  (args: SessionsListFrameArgs) =>
  (frame: StreamServerMessage): void => {
    if (frame.type === 'error') {
      args.stop()
      args.retry.failed()
      return
    }
    if (frame.type === 'snapshot') args.retry.settled()
    if (isSessionsListMessage(frame)) args.list.handleMessage(frame)
  }

export const foldSessionsMessage = (args: {
  rows: readonly StreamSessionRow[] | undefined
  message: SessionsListMessage
}): readonly StreamSessionRow[] | undefined => {
  const { rows, message } = args
  if (
    message.type === 'projects-changed' ||
    message.type === 'backlog-changed' ||
    message.type === 'routines-changed'
  )
    return rows
  if (message.type === 'snapshot') return message.rows
  // A delta before the first snapshot would otherwise replace the whole list with one row.
  if (rows === undefined) return undefined
  if (message.type === 'remove') return rows.filter((row) => row.sessionId !== message.sessionId)
  const exists = rows.some((row) => row.sessionId === message.row.sessionId)
  if (!exists) return [...rows, message.row]
  return rows.map((row) => (row.sessionId === message.row.sessionId ? message.row : row))
}

export const createSessionsList = (): SessionsList => {
  let rows: readonly StreamSessionRow[] | undefined
  const listeners = new Set<() => void>()
  const projectsListeners = new Set<() => void>()
  const backlogListeners = new Set<BacklogListener>()
  const routinesListeners = new Set<RoutinesListener>()
  const notify = (targets: ReadonlySet<() => void>): void => {
    for (const listener of [...targets]) listener()
  }
  const notifyBacklog = (projectId: string | undefined): void => {
    for (const listener of [...backlogListeners]) listener(projectId)
  }
  const notifyRoutines = (projectId: string | undefined): void => {
    for (const listener of [...routinesListeners]) listener(projectId)
  }
  return {
    handleMessage: (message) => {
      const next = foldSessionsMessage({ rows, message })
      if (next !== rows) {
        rows = next
        notify(listeners)
      }
      if (message.type === 'snapshot' || message.type === 'projects-changed')
        notify(projectsListeners)
      if (message.type === 'snapshot') {
        notifyBacklog(undefined)
        notifyRoutines(undefined)
      }
      if (message.type === 'backlog-changed') notifyBacklog(message.projectId)
      if (message.type === 'routines-changed') notifyRoutines(message.projectId)
    },
    view: {
      getSnapshot: () => rows,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => void listeners.delete(listener)
      },
      subscribeProjectsChanged: (listener) => {
        projectsListeners.add(listener)
        return () => void projectsListeners.delete(listener)
      },
      subscribeBacklogChanged: (listener) => {
        backlogListeners.add(listener)
        return () => void backlogListeners.delete(listener)
      },
      subscribeRoutinesChanged: (listener) => {
        routinesListeners.add(listener)
        return () => void routinesListeners.delete(listener)
      },
    },
  }
}
