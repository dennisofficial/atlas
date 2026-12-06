'use client'

import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { toast } from 'sonner'

import type { Project, ProjectMove } from '@dltech/atlas-wire/web'

import { moveProject } from '@/features/projects/data/projects-api'
import { PROJECTS_KEY } from '@/lib/cloud-keys'

import { reorderedProjects } from './project-reorder'

type CachedProjects = { value: Project[] }

const QUERY_KEY = [PROJECTS_KEY]

export async function moveProjectInCache(args: {
  client: QueryClient
  move: ProjectMove
  send: (move: ProjectMove) => Promise<Project[]>
  onError: (error: unknown) => void
}): Promise<void> {
  const { client, move } = args
  const previous = client.getQueryData<CachedProjects>(QUERY_KEY)
  if (previous === undefined) return
  await client.cancelQueries({ queryKey: QUERY_KEY })
  client.setQueryData<CachedProjects>(QUERY_KEY, {
    value: reorderedProjects({ projects: previous.value, move }),
  })
  try {
    const projects = await args.send(move)
    client.setQueryData<CachedProjects>(QUERY_KEY, { value: projects })
  } catch (error) {
    client.setQueryData<CachedProjects>(QUERY_KEY, previous)
    args.onError(error)
  }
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
