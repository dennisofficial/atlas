'use client'

import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { ContextMirrorListOutput, ContextMirrorReadOutput } from '@dltech/atlas-protocol'
import type { ContextChange } from '@dltech/atlas-session-details'

import { api, cloudCall } from '@/lib/api-client'

export const contextMirrorKey = (sessionId: string) => ['context-mirror', sessionId] as const

export const contextFileKey = (args: { sessionId: string; path: string }) =>
  ['context-file', args.sessionId, args.path] as const

export const contextFilesKey = (sessionId: string) => ['context-file', sessionId] as const

export const fetchContextMirror = (sessionId: string): Promise<ContextMirrorListOutput> =>
  cloudCall(api.contextMirror.list.query({ sessionId }))

export const fetchContextFile = (args: {
  sessionId: string
  path: string
}): Promise<ContextMirrorReadOutput> => cloudCall(api.contextMirror.read.query(args))

export function useContextMirror(sessionId: string) {
  return useQuery({
    queryKey: contextMirrorKey(sessionId),
    queryFn: () => fetchContextMirror(sessionId),
  })
}

export function useContextFile(args: { sessionId: string; path: string }) {
  return useQuery({
    queryKey: contextFileKey(args),
    queryFn: () => fetchContextFile(args),
  })
}

export function useContextMirrorRefresh(args: {
  sessionId: string
  changed: ContextChange | undefined
  turnEnds: number
}): void {
  const queryClient = useQueryClient()
  const seenChange = useRef<number | undefined>(undefined)
  const seenTurnEnds = useRef<number>(args.turnEnds)
  const { sessionId, changed, turnEnds } = args

  useEffect(() => {
    if (changed === undefined || seenChange.current === changed.seq) return
    seenChange.current = changed.seq
    void queryClient.invalidateQueries({ queryKey: contextMirrorKey(sessionId) })
    for (const path of changed.paths) {
      void queryClient.invalidateQueries({ queryKey: contextFileKey({ sessionId, path }) })
    }
  }, [changed, sessionId, queryClient])

  useEffect(() => {
    if (turnEnds === seenTurnEnds.current) return
    seenTurnEnds.current = turnEnds
    void queryClient.invalidateQueries({ queryKey: contextMirrorKey(sessionId) })
    void queryClient.invalidateQueries({ queryKey: contextFilesKey(sessionId) })
  }, [turnEnds, sessionId, queryClient])
}
