'use client'

import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { toast } from 'sonner'

import type { Project, ProjectMove } from '@dltech/atlas-wire/web'

import { createProjectMoveGate, type ProjectMoveGate } from '@dltech/atlas-client/stream'

import { moveProject } from '@/features/projects/data/projects-api'
import { PROJECTS_KEY } from '@/lib/cloud-keys'

import { reorderedProjects } from './project-reorder'

type CachedProjects = { value: Project[] }

const QUERY_KEY = [PROJECTS_KEY]

const latestMoveByClient = new WeakMap<QueryClient, number>()
const moveGates = new WeakMap<QueryClient, ProjectMoveGate>()

const gateOf = (client: QueryClient): ProjectMoveGate => {
  const known = moveGates.get(client)
  if (known !== undefined) return known
  const gate = createProjectMoveGate()
  moveGates.set(client, gate)
  return gate
}

export const requestProjectsRefresh = (client: QueryClient): void => {
  if (!gateOf(client).requestRefresh()) return
  void client
    .cancelQueries({ queryKey: QUERY_KEY })
    .then(() => client.invalidateQueries({ queryKey: QUERY_KEY }))
}

const startMove = (client: QueryClient): (() => boolean) => {
  const sequence = (latestMoveByClient.get(client) ?? 0) + 1
  latestMoveByClient.set(client, sequence)
  return () => latestMoveByClient.get(client) === sequence
}

export async function moveProjectInCache(args: {
  client: QueryClient
  move: ProjectMove
  send: (move: ProjectMove) => Promise<Project[]>
  onError: (error: unknown) => void
}): Promise<void> {
  const { client, move } = args
  if (client.getQueryData<CachedProjects>(QUERY_KEY) === undefined) return
  await client.cancelQueries({ queryKey: QUERY_KEY })
  const previous = client.getQueryData<CachedProjects>(QUERY_KEY)
  if (previous === undefined) return
  const gate = gateOf(client)
  const isLatestMove = startMove(client)
  gate.startMove()
  client.setQueryData<CachedProjects>(QUERY_KEY, {
    value: reorderedProjects({ projects: previous.value, move }),
  })
  try {
    const projects = await args.send(move)
    if (isLatestMove()) client.setQueryData<CachedProjects>(QUERY_KEY, { value: projects })
  } catch (error) {
    args.onError(error)
    const isLatestFailure = isLatestMove()
    if (isLatestFailure) client.setQueryData<CachedProjects>(QUERY_KEY, previous)
    if (gate.settleMove()) requestProjectsRefresh(client)
    else if (isLatestFailure) void client.invalidateQueries({ queryKey: QUERY_KEY })
    return
  }
  if (gate.settleMove()) requestProjectsRefresh(client)
}

const handleMoveError = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : 'Could not move the project')

export function useProjectReorder(): (move: ProjectMove) => void {
  const client = useQueryClient()
  return useCallback(
    (move: ProjectMove) =>
      void moveProjectInCache({ client, move, send: moveProject, onError: handleMoveError }),
    [client],
  )
}
