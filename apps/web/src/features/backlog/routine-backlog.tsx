'use client'

import { useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'

import { BacklogAddSheet, BacklogItemSheet } from './backlog-item-sheet'
import { BacklogList } from './backlog-list'

export function RoutineBacklog({ projectId, routineId }: { projectId: string; routineId: string }) {
  const [opened, setOpened] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const handleAdd = () => setAdding(true)
  const handleAddClosed = () => setAdding(false)
  const handleItemClosed = () => setOpened(null)
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs text-muted-foreground">Backlog</h2>
        <Button size="xs" variant="ghost" onClick={handleAdd}>
          Add item
        </Button>
      </div>
      <BacklogList
        projectId={projectId}
        routineId={routineId}
        onOpen={setOpened}
        onAdd={handleAdd}
      />
      <BacklogItemSheet projectId={projectId} number={opened} onClose={handleItemClosed} />
      <BacklogAddSheet
        projectId={projectId}
        routineId={routineId}
        open={adding}
        onClose={handleAddClosed}
      />
    </section>
  )
}
