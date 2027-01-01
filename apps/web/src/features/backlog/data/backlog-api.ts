'use client'

import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { type BacklogMove, movedItems } from '@dltech/atlas-client/backlog'
import { CLOSED_BACKLOG_STATES, EBacklogState } from '@dltech/atlas-core'
import type {
  BacklogAnswerInput,
  BacklogDecisionsOutput,
  BacklogListOutput,
  BacklogReadOutput,
  BacklogUpdateInput,
} from '@dltech/atlas-protocol'

import { api, cloudCall } from '@/lib/api-client'
import { type CloudQuery, useCloudQuery } from '@/lib/use-cloud-query'

type ItemKey = { projectId: string; number: number }
type ListScope = {
  projectId: string
  routineId: string | null | undefined
  search?: string | undefined
}

const BACKLOG_PREFIX = 'backlog:'
const MOVE_KEY = 'backlog-move'
export const BACKLOG_DECISIONS_KEY = 'backlog-decisions'

const projectPrefixOf = (projectId: string): string => `${BACKLOG_PREFIX}${projectId}:`

const listKeyOf = ({ routineId, search = '' }: ListScope): string =>
  `${routineId === undefined ? 'all' : `routine=${routineId ?? ''}`}:${search}`

export const openBacklogKeyOf = (scope: ListScope): string =>
  `${projectPrefixOf(scope.projectId)}open:${listKeyOf(scope)}`

const closedBacklogKeyOf = (scope: ListScope): string =>
  `${projectPrefixOf(scope.projectId)}closed:${listKeyOf(scope)}`

const shippedBacklogKeyOf = (scope: ListScope): string =>
  `${projectPrefixOf(scope.projectId)}shipped:${listKeyOf(scope)}`

const itemKeyOf = ({ projectId, number }: ItemKey): string =>
  `${projectPrefixOf(projectId)}item:${number}`

const movesInFlight = (args: { client: QueryClient; projectId: string }): number =>
  args.client.isMutating({ mutationKey: [MOVE_KEY, args.projectId] })

const isOrderHeld = (args: { client: QueryClient; key: string }): boolean => {
  const [, projectId = '', list] = args.key.split(':')
  return list === 'open' && movesInFlight({ client: args.client, projectId }) > 0
}

export const refreshBacklog = (args: {
  client: QueryClient
  projectId: string | undefined
}): Promise<void> => {
  const { client, projectId } = args
  const prefix = projectId === undefined ? BACKLOG_PREFIX : projectPrefixOf(projectId)
  return client.invalidateQueries({
    predicate: ({ queryKey: [key] }) => {
      if (key === BACKLOG_DECISIONS_KEY) return true
      if (typeof key !== 'string' || !key.startsWith(prefix)) return false
      return !isOrderHeld({ client, key })
    },
  })
}

const queryOf = (search: string | undefined): { query?: string } =>
  search === undefined || search === '' ? {} : { query: search }

export function useOpenBacklog(scope: ListScope): CloudQuery<BacklogListOutput> {
  const { projectId, routineId, search } = scope
  const load = useCallback(
    () => cloudCall(api.backlog.list.query({ projectId, routineId, ...queryOf(search) })),
    [projectId, routineId, search],
  )
  return useCloudQuery({ key: openBacklogKeyOf(scope), load })
}

export function useClosedBacklog(scope: ListScope): CloudQuery<BacklogListOutput> {
  const { projectId, routineId, search } = scope
  const load = useCallback(
    () =>
      cloudCall(
        api.backlog.list.query({
          projectId,
          routineId,
          states: [...CLOSED_BACKLOG_STATES],
          ...queryOf(search),
        }),
      ),
    [projectId, routineId, search],
  )
  return useCloudQuery({ key: closedBacklogKeyOf(scope), load })
}

export function useShippedBacklog({
  projectId,
  routineId,
}: {
  projectId: string
  routineId: string
}): CloudQuery<BacklogListOutput> {
  const load = useCallback(
    () =>
      cloudCall(api.backlog.list.query({ projectId, routineId, states: [EBacklogState.Shipped] })),
    [projectId, routineId],
  )
  return useCloudQuery({ key: shippedBacklogKeyOf({ projectId, routineId }), load })
}

export function useBacklogItem({ projectId, number }: ItemKey): CloudQuery<BacklogReadOutput> {
  const load = useCallback(
    () => cloudCall(api.backlog.read.query({ projectId, number })),
    [projectId, number],
  )
  return useCloudQuery({ key: itemKeyOf({ projectId, number }), load })
}

const fetchDecisions = (): Promise<BacklogDecisionsOutput> =>
  cloudCall(api.backlog.decisions.query())

export function useBacklogDecisions(): CloudQuery<BacklogDecisionsOutput> {
  return useCloudQuery({ key: BACKLOG_DECISIONS_KEY, load: fetchDecisions })
}

const accepted = async <T extends { ok: boolean }>(
  call: Promise<T | { ok: false; message: string }>,
): Promise<Extract<T, { ok: true }>> => {
  const outcome = await call
  if (!outcome.ok && 'message' in outcome) throw new Error(outcome.message)
  return outcome as Extract<T, { ok: true }>
}

function useBacklogMutation<TInput extends { projectId: string }, TOutput>(
  send: (input: TInput) => Promise<TOutput>,
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: send,
    onSettled: (_output, _failure, { projectId }) => refreshBacklog({ client, projectId }),
  })
}

export const useAddBacklogItem = () =>
  useBacklogMutation((input: Parameters<typeof api.backlog.add.mutate>[0]) =>
    cloudCall(api.backlog.add.mutate(input)),
  )

export const useUpdateBacklogItem = () =>
  useBacklogMutation((input: BacklogUpdateInput) =>
    accepted(cloudCall(api.backlog.update.mutate(input))),
  )

export const useAnswerBacklogItem = () =>
  useBacklogMutation((input: BacklogAnswerInput) =>
    accepted(cloudCall(api.backlog.answer.mutate(input))),
  )

export const useReleaseBacklogItem = () =>
  useBacklogMutation((input: ItemKey) => accepted(cloudCall(api.backlog.release.mutate(input))))

export const useStartBacklogItem = () =>
  useBacklogMutation((input: ItemKey) => accepted(cloudCall(api.backlog.start.mutate(input))))

export const useTalkAboutBacklogItem = () =>
  useBacklogMutation((input: ItemKey & { text: string }) =>
    accepted(cloudCall(api.backlog.talk.mutate(input))),
  )

type CachedList = { value: BacklogListOutput }

export function useMoveBacklogItem(args: {
  scope: ListScope
  onFailure: (failure: unknown) => void
}) {
  const client = useQueryClient()
  const { projectId } = args.scope
  const queryKey = [openBacklogKeyOf(args.scope)]
  return useMutation({
    mutationKey: [MOVE_KEY, projectId],
    scope: { id: `${MOVE_KEY}:${projectId}` },
    mutationFn: ({ number, place }: BacklogMove) =>
      accepted(cloudCall(api.backlog.update.mutate({ projectId, number, place }))),
    onMutate: async (move) => {
      await client.cancelQueries({ queryKey })
      const shown = client.getQueryData<CachedList>(queryKey)
      if (shown === undefined) return
      const items = [...movedItems({ items: shown.value.items, move })]
      client.setQueryData<CachedList>(queryKey, { value: { ...shown.value, items } })
    },
    onError: args.onFailure,
    onSettled: () => {
      if (movesInFlight({ client, projectId }) > 1) return
      void client.invalidateQueries({
        predicate: ({ queryKey: [key] }) =>
          typeof key === 'string' && key.startsWith(projectPrefixOf(projectId)),
      })
    },
  })
}
