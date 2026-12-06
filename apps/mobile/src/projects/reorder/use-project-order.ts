import { useMemo, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { useProjectsResource } from '../use-projects'
import { orderedProjectsOf, projectMoveOf } from './reorder-math'

export const MOVE_FAILED = 'The new order could not be saved.'

export const useProjectOrder = () => {
  const { api } = useAuth()
  const resource = useProjectsResource({ api })
  const [order, setOrder] = useState<string[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const projects = useMemo(
    () => orderedProjectsOf({ projects: resource.projects, order }),
    [resource.projects, order],
  )

  const handleMove = async ({ from, to }: { from: number; to: number }) => {
    if (api === undefined) return
    const previous = projects.map((project) => project.id)
    const move = projectMoveOf({ ids: previous, from, to })
    if (move === null) return
    setFailure(null)
    setOrder(move.ids)
    try {
      const saved = await api.projects.move.mutate({
        projectId: move.projectId,
        beforeProjectId: move.beforeProjectId,
      })
      setOrder(saved.map((project) => project.id))
    } catch {
      setOrder(previous)
      setFailure(MOVE_FAILED)
    }
  }

  return { projects, state: resource.state, reload: resource.reload, failure, handleMove }
}
