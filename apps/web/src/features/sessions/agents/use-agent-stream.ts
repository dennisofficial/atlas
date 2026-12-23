'use client'

import { useMemo } from 'react'

import { threadSessionLog } from '@dltech/atlas-client/stream'

import { sessionLog, sessionStream } from '../data/session-stream'
import { useSessionStream, type SessionStream } from '../data/use-session-stream'

export function useAgentStream({
  sessionId,
  agentId,
}: {
  sessionId: string
  agentId: string
}): SessionStream {
  const log = useMemo(() => threadSessionLog({ log: sessionLog(), threadId: agentId }), [agentId])
  return useSessionStream({ sessionId, threadId: agentId, connection: sessionStream, log })
}
