import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { createProjectMoveGate } from '@dltech/atlas-client/stream'

import { useAuth } from '../../auth/auth-provider'
import { subscribeProjectsChanged } from '../../sessions/projects-change'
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
  const gate = useRef(createProjectMoveGate())
  const adoptServerOrder = useRef(false)
  const heldProjects = useRef(resource.projects)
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
  const reload = resource.reload
  const projects = useMemo(
    () => orderedProjectsOf({ projects: resource.projects, order }),
    [resource.projects, order],
  )

  useEffect(() => {
    if (heldProjects.current === resource.projects) return
    heldProjects.current = resource.projects
    if (!adoptServerOrder.current) return
    if (gate.current.isMoving()) return
    adoptServerOrder.current = false
    setOrder(null)
  }, [resource.projects])

  const handleProjectsChanged = useCallback(() => {
    if (!gate.current.requestRefresh()) return
    adoptServerOrder.current = true
    reload()
  }, [reload])

  useEffect(() => subscribeProjectsChanged(handleProjectsChanged), [handleProjectsChanged])

  const handleMove = async ({ projectId, to }: { projectId: string; to: number }) => {
    if (api === undefined) return
    const previous = projects.map((project) => project.id)
    const move = projectMoveOf({ ids: previous, projectId, to })
    if (move === null) return
    gate.current.startMove()
    try {
      await moves.run({ move, previous })
    } finally {
      if (gate.current.settleMove()) {
        adoptServerOrder.current = true
        reload()
      }
    }
  }

  return { projects, state: resource.state, reload, failure, handleMove }
}
