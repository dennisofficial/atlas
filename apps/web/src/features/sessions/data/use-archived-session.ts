'use client'

import type { SessionSummary } from '@dltech/atlas-protocol'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { ARCHIVED_SESSIONS_KEY, SESSIONS_KEY, SESSION_SUMMARY_KEY } from '@/lib/cloud-keys'

import { fetchSessionSummary } from './archived-sessions-api'

export enum EArchivedSessionState {
  Loading = 'loading',
  Error = 'error',
  Missing = 'missing',
  Ready = 'ready',
}

export function useArchivedSession(args: {
  sessionId: string
  listed: SessionSummary | undefined
}) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: [SESSION_SUMMARY_KEY, args.sessionId],
    queryFn: () => fetchSessionSummary(args.sessionId),
    enabled: args.listed === undefined,
    staleTime: 15_000,
  })
  const summary = args.listed ?? query.data ?? undefined
  const state = stateOf(args.listed, query)
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: [SESSIONS_KEY] })
    void queryClient.invalidateQueries({ queryKey: [SESSION_SUMMARY_KEY, args.sessionId] })
    void queryClient.invalidateQueries({ queryKey: [ARCHIVED_SESSIONS_KEY] })
  }, [queryClient, args.sessionId])
  const retry = useCallback(() => {
    void query.refetch()
  }, [query.refetch])
  return {
    summary,
    state,
    archived: summary?.archivedAt !== null && summary?.archivedAt !== undefined,
    sandboxRemoved: summary?.sandboxRemoved === true,
    retrying: query.isFetching,
    refresh,
    retry,
  }
}

function stateOf(
  listed: SessionSummary | undefined,
  query: { isPending: boolean; isError: boolean; data: SessionSummary | null | undefined },
): EArchivedSessionState {
  if (listed !== undefined) return EArchivedSessionState.Ready
  if (query.isPending) return EArchivedSessionState.Loading
  if (query.isError) return EArchivedSessionState.Error
  if (query.data === null) return EArchivedSessionState.Missing
  return EArchivedSessionState.Ready
}
