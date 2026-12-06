'use client'

import { useDragOperation } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'

import { ProjectGroup, type ProjectGroupProps } from './shell-project-group'

const PROJECT_GROUP_SORT_KIND = 'project-group'

export function SortableProjectGroup({
  projectId,
  index,
  ...props
}: Omit<ProjectGroupProps, 'reorder'> & { projectId: string; index: number }) {
  const sortable = useSortable({ id: projectId, index, type: PROJECT_GROUP_SORT_KIND })
  const operation = useDragOperation()
  return (
    <ProjectGroup
      {...props}
      reorder={{
        cardRef: sortable.ref,
        handleRef: sortable.handleRef,
        dragging: sortable.isDragging,
        suppressHoverCard: operation.source !== null && operation.source !== undefined,
      }}
    />
  )
}
