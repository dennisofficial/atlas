import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

import type { ApiClient } from '@dltech/atlas-api-router'
import {
  ESessionConnection,
  threadSessionLog,
  type FollowedSession,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'

import { sessionLog, sessionStream } from './session-stream'

const NOT_FOLLOWING: SessionSnapshot = {
  events: [],
  foldable: [],
  quickStops: [],
  pending: { pending: [] },
  cursor: undefined,
  status: undefined,
  prompts: [],
  overlay: undefined,
  shells: {},
  toolOutputs: new Map(),
  connection: ESessionConnection.Reconnecting,
  error: undefined,
  skipped: 0,
  writerAhead: false,
  fromCache: false,
}

const notFollowingSnapshot = (): SessionSnapshot => NOT_FOLLOWING

export function useSession(args: {
  sessionId: string
  threadId?: string | undefined
  api: ApiClient | undefined
}): {
  snapshot: SessionSnapshot
  loadOlder: () => Promise<number>
  loadThrough: (seq: number) => Promise<number>
} {
  const [followed, setFollowed] = useState<FollowedSession | undefined>(undefined)
  const followedRef = useRef<FollowedSession | undefined>(undefined)

  const { sessionId, threadId, api } = args

  useLayoutEffect(() => {
    if (api === undefined) return undefined
    const device = sessionLog()
    const log = threadId === undefined ? device : threadSessionLog({ log: device, threadId })
    const session = sessionStream(api).follow({ sessionId, threadId, log })
    followedRef.current = session
    setFollowed(session)
    return () => {
      followedRef.current = undefined
      session.close()
      setFollowed(undefined)
    }
  }, [sessionId, threadId, api])

  const subscribe = useCallback(
    (listener: () => void) => followed?.subscribe(listener) ?? (() => undefined),
    [followed],
  )
  const snapshot = useSyncExternalStore(subscribe, followed?.getSnapshot ?? notFollowingSnapshot)
  const loadOlder = useCallback(() => followedRef.current?.loadOlder() ?? Promise.resolve(0), [])
  const loadThrough = useCallback(
    (seq: number) => followedRef.current?.loadThrough(seq) ?? Promise.resolve(0),
    [],
  )
  return { snapshot, loadOlder, loadThrough }
}
