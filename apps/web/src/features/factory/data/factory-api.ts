'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { type FactoryRunEntry, mergedFactoryRunsOf } from '@dltech/atlas-client/factory'
import type {
  FactoryJob,
  FactoryListOutput,
  FactoryTurnOnInput,
  FactoryView,
  RoutineUpdateInput,
} from '@dltech/atlas-protocol'

import {
  fetchRoutineRuns,
  refreshRoutines,
  removeRoutine,
  runRoutineNow,
  updateRoutine,
} from '@/features/routines/data/routines-api'
import { api, cloudCall } from '@/lib/api-client'
import { type CloudQuery, useCloudQuery } from '@/lib/use-cloud-query'

import {
  factoryKeyOf,
  factoryListKeyOf,
  factoryPromptKeyOf,
  factoryRunsKeyOf,
  refreshFactory,
} from './factory-keys'

const HISTORY_LIMIT = 30

const sinceInput = (since: string | null): { since?: string } => (since === null ? {} : { since })

export function useFactoryList(since: string | null): CloudQuery<FactoryListOutput> {
  const load = useCallback(() => cloudCall(api.factory.list.query(sinceInput(since))), [since])
  return useCloudQuery({ key: factoryListKeyOf(since), load })
}

export function useFactory(args: {
  projectId: string
  since: string | null
}): CloudQuery<FactoryView> {
  const { projectId, since } = args
  const load = useCallback(
    () => cloudCall(api.factory.read.query({ projectId, ...sinceInput(since) })),
    [projectId, since],
  )
  return useCloudQuery({ key: factoryKeyOf(args), load })
}

export function useFactoryRuns(args: {
  projectId: string
  jobs: readonly FactoryJob[]
}): CloudQuery<readonly FactoryRunEntry[]> {
  const { projectId, jobs } = args
  const routineIds = jobs.map((job) => job.routine.routineId)
  const load = useCallback(async () => {
    const withRuns = await Promise.all(
      jobs.map(async ({ routine }) => ({
        routineId: routine.routineId,
        name: routine.name,
        runs: await fetchRoutineRuns(routine.routineId),
      })),
    )
    return mergedFactoryRunsOf({ jobs: withRuns, limit: HISTORY_LIMIT })
  }, [jobs])
  return useCloudQuery({ key: factoryRunsKeyOf({ projectId, routineIds }), load })
}

export function useJobPrompt(routineId: string): CloudQuery<string> {
  const load = useCallback(
    async () => (await cloudCall(api.routines.runPrompt.query({ routineId }))).prompt,
    [routineId],
  )
  return useCloudQuery({ key: factoryPromptKeyOf(routineId), load })
}

function useFactoryMutation<TInput, TOutput>(send: (input: TInput) => Promise<TOutput>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: send,
    onSettled: () => Promise.all([refreshFactory(client), refreshRoutines(client)]),
  })
}

export const useTurnOnFactory = () =>
  useFactoryMutation((input: FactoryTurnOnInput) => cloudCall(api.factory.turnOn.mutate(input)))

export const useTurnOffFactory = () =>
  useFactoryMutation((projectId: string) => cloudCall(api.factory.turnOff.mutate({ projectId })))

export const useUpdateFactoryJob = () =>
  useFactoryMutation((input: RoutineUpdateInput) => updateRoutine(input))

export const useRemoveFactoryJob = () =>
  useFactoryMutation((routineId: string) => removeRoutine(routineId))

export const useRunFactoryJob = () =>
  useFactoryMutation((routineId: string) => runRoutineNow(routineId))
