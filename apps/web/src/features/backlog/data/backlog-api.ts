'use client'

import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { type BacklogMove, movedItems } from '@dltech/atlas-client/backlog'
import { CLOSED_BACKLOG_STATES } from '@dltech/atlas-core'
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
type ListScope = { projectId: string; routineId: string | null | undefined }

const BACKLOG_PREFIX = 'backlog:'
export const BACKLOG_DECISIONS_KEY = 'backlog-decisions'

const projectPrefixOf = (projectId: string): string => `${BACKLOG_PREFIX}${projectId}:`

const routineKeyOf = (routineId: string | null | undefined): string =>
  routineId === undefined ? 'all' : `routine=${routineId ?? ''}`

export const openBacklogKeyOf = ({ projectId, routineId }: ListScope): string =>
  `${projectPrefixOf(projectId)}open:${routineKeyOf(routineId)}`

const closedBacklogKeyOf = ({ projectId, routineId }: ListScope): string =>
  `${projectPrefixOf(projectId)}closed:${routineKeyOf(routineId)}`

const itemKeyOf = ({ projectId, number }: ItemKey): string =>
  `${projectPrefixOf(projectId)}item:${number}`

export const refreshBacklog = (args: {
  client: QueryClient
  projectId: string | undefined
}): Promise<void> => {
  const prefix = args.projectId === undefined ? BACKLOG_PREFIX : projectPrefixOf(args.projectId)
  return args.client.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      key === BACKLOG_DECISIONS_KEY || (typeof key === 'string' && key.startsWith(prefix)),
  })
}

export function useOpenBacklog({ projectId, routineId }: ListScope): CloudQuery<BacklogListOutput> {
  const load = useCallback(
    () => cloudCall(api.backlog.list.query({ projectId, routineId })),
    [projectId, routineId],
  )
  return useCloudQuery({ key: openBacklogKeyOf({ projectId, routineId }), load })
}

export function useClosedBacklog({
  projectId,
  routineId,
}: ListScope): CloudQuery<BacklogListOutput> {
  const load = useCallback(
    () =>
      cloudCall(
        api.backlog.list.query({ projectId, routineId, states: [...CLOSED_BACKLOG_STATES] }),
      ),
    [projectId, routineId],
  )
  return useCloudQuery({ key: closedBacklogKeyOf({ projectId, routineId }), load })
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

export function useMoveBacklogItem(scope: ListScope) {
  const client = useQueryClient()
  const { projectId } = scope
  const queryKey = [openBacklogKeyOf(scope)]
  return useMutation({
    mutationFn: ({ number, place }: BacklogMove) =>
      accepted(cloudCall(api.backlog.update.mutate({ projectId, number, place }))),
    onMutate: async (move) => {
      await client.cancelQueries({ queryKey })
      const before = client.getQueryData<CachedList>(queryKey)
      if (before !== undefined) {
        const items = [...movedItems({ items: before.value.items, move })]
        client.setQueryData<CachedList>(queryKey, { value: { ...before.value, items } })
      }
      return { before }
    },
    onError: (_failure, _move, held) => {
      if (held?.before !== undefined) client.setQueryData(queryKey, held.before)
    },
    onSettled: () => refreshBacklog({ client, projectId }),
  })
}
