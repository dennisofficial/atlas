import { useMemo, useRef, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { useProjectsResource } from '../use-projects'
import { createProjectMoves } from './project-moves'
import { orderedProjectsOf, projectMoveOf } from './reorder-math'

export const useProjectOrder = () => {
  const { api } = useAuth()
  const resource = useProjectsResource({ api })
  const [order, setOrder] = useState<string[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const apiRef = useRef(api)
  apiRef.current = api
  const [moves] = useState(() =>
    createProjectMoves({
      save: async (move) => {
        const current = apiRef.current
        if (current === undefined) throw new Error('signed out')
        return current.projects.move.mutate({
          projectId: move.projectId,
          beforeProjectId: move.beforeProjectId,
        })
      },
      onOrder: setOrder,
      onFailure: setFailure,
    }),
  )
  const projects = useMemo(
    () => orderedProjectsOf({ projects: resource.projects, order }),
    [resource.projects, order],
  )

  const handleMove = async ({ from, to }: { from: number; to: number }) => {
    if (api === undefined) return
    const previous = projects.map((project) => project.id)
    const move = projectMoveOf({ ids: previous, from, to })
    if (move === null) return
    await moves.run({ move, previous })
  }

  return { projects, state: resource.state, reload: resource.reload, failure, handleMove }
}
