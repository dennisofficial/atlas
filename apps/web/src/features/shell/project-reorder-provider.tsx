'use client'

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import type { ReactNode } from 'react'

import type { ProjectMove } from '@dltech/atlas-wire/web'

import { projectMoveOf } from './project-reorder'

export function ProjectReorderProvider({
  visibleIds,
  onMoveProject,
  children,
}: {
  visibleIds: readonly string[]
  onMoveProject: (move: ProjectMove) => void
  children: ReactNode
}) {
  const handleDragEnd = (event: DragEndEvent) => {
    if (event.canceled) return
    const { source } = event.operation
    if (!isSortable(source)) return
    const projectId = source.id
    if (typeof projectId !== 'string') return
    const move = projectMoveOf({ visibleIds, projectId, to: source.index })
    if (move !== null) onMoveProject(move)
  }
  return <DragDropProvider onDragEnd={handleDragEnd}>{children}</DragDropProvider>
}
