'use client'

import { useState } from 'react'

import {
  backlogDraftOf,
  backlogEditOf,
  type BacklogItemDraft,
  backlogSaveOf,
  NO_ROUTINE,
  routineFilterOf,
} from '@dltech/atlas-client/backlog'
import { BACKLOG_TITLE_MAX } from '@dltech/atlas-core'
import type { BacklogItemView } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { Field, FieldDescription, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { SheetFooter } from '@dltech/atlas-ui/components/sheet'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

import { useRoutines } from '@/features/routines/data/routines-api'
import { messageOf } from '@/features/threads/data/message-of'

import { useAddBacklogItem, useUpdateBacklogItem } from './data/backlog-api'

export function BacklogItemForm({
  projectId,
  item,
  routineId,
  onDone,
}: {
  projectId: string
  item?: BacklogItemView | undefined
  routineId?: string | null | undefined
  onDone: () => void
}) {
  const add = useAddBacklogItem()
  const update = useUpdateBacklogItem()
  const routines = (useRoutines().data ?? []).filter((routine) => routine.projectId === projectId)
  const [opened] = useState(() => backlogDraftOf({ item, routineId }))
  const [draft, setDraft] = useState(opened)
  const [failure, setFailure] = useState<string | null>(null)
  const saving = add.isPending || update.isPending
  const patch = (next: Partial<BacklogItemDraft>) =>
    setDraft((current) => ({ ...current, ...next }))

  const submit = async () => {
    const save = backlogSaveOf(draft)
    if (!save.ok) return setFailure(save.reason)
    setFailure(null)
    try {
      if (item === undefined) await add.mutateAsync({ projectId, ...save.body })
      else {
        const changes = backlogEditOf({ before: opened, after: save.body })
        if (changes !== undefined) {
          await update.mutateAsync({ projectId, number: item.number, ...changes })
        }
      }
      onDone()
    } catch (error) {
      setFailure(messageOf(error))
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submit()
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={handleSubmit}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-1">
        <Field>
          <FieldLabel htmlFor="backlog-title">Title</FieldLabel>
          <Input
            id="backlog-title"
            value={draft.title}
            onChange={(event) => patch({ title: event.target.value })}
            maxLength={BACKLOG_TITLE_MAX}
            autoFocus
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="backlog-problem">What is wrong</FieldLabel>
          <Textarea
            id="backlog-problem"
            className="min-h-28"
            value={draft.problem}
            onChange={(event) => patch({ problem: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="backlog-evidence">Evidence</FieldLabel>
          <Textarea
            id="backlog-evidence"
            className="min-h-20 font-mono"
            value={draft.evidence}
            onChange={(event) => patch({ evidence: event.target.value })}
          />
          <FieldDescription>Optional. Name files as path:line.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="backlog-routine">Routine</FieldLabel>
          <NativeSelect
            id="backlog-routine"
            className="w-full"
            value={draft.routineId ?? NO_ROUTINE}
            onChange={(event) => patch({ routineId: routineFilterOf(event.target.value) ?? null })}
          >
            <NativeSelectOption value={NO_ROUTINE}>No routine</NativeSelectOption>
            {routines.map((routine) => (
              <NativeSelectOption key={routine.routineId} value={routine.routineId}>
                {routine.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>The runs of this routine see the item first.</FieldDescription>
        </Field>
        {failure === null ? null : (
          <p role="alert" className="text-xs text-destructive">
            {failure}
          </p>
        )}
      </div>
      <SheetFooter className="flex-row justify-end">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {item === undefined ? 'Add item' : 'Save item'}
        </Button>
      </SheetFooter>
    </form>
  )
}
