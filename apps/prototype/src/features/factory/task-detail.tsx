import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import { Field, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import type { Task } from './fixtures/factories'
import type { ReactNode } from 'react'

export function Detail({
  task,
  save,
  previous,
  next,
  shift,
  children,
}: {
  task: Task
  save: (item: Task) => void
  previous?: Task
  next?: Task
  shift: (target: Task) => void
  children: (cancel: () => void) => ReactNode
}) {
  const [edit, setEdit] = useState(false)
  const [reason, setReason] = useState<string>()
  if (edit) return children(() => setEdit(false))
  return (
    <>
      <p className="text-[13px] text-foreground/75">
        {task.job} · {task.pr ? 'In review' : task.session ? 'In progress' : 'Queued'}
      </p>
      <h3 className="text-base font-medium">{task.title}</h3>
      <p>{task.detail}</p>
      {task.evidence && <code className="text-xs text-foreground/75">{task.evidence}</code>}
      {task.session && (
        <section className="rounded-lg border p-3">
          <h4 className="font-medium">Session · {task.session}</h4>
          <p className="mt-1 text-foreground/75">
            Atlas bot{' '}
            {task.pr ? `opened #${task.pr} for review. Checks passed.` : 'is working on this item.'}
          </p>
        </section>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setEdit(true)}>
          Edit
        </Button>
        <Button
          aria-label="Move up"
          disabled={!previous}
          variant="outline"
          onClick={() => previous && shift(previous)}
        >
          <ArrowUp />
        </Button>
        <Button
          aria-label="Move down"
          disabled={!next}
          variant="outline"
          onClick={() => next && shift(next)}
        >
          <ArrowDown />
        </Button>
        {!task.session && (
          <Button variant="ghost" onClick={() => setReason('')}>
            Drop item
          </Button>
        )}
      </div>
      {reason !== undefined && (
        <Field>
          <FieldLabel htmlFor="reason">Why should Atlas skip this?</FieldLabel>
          <Input
            id="reason"
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
          <Button
            variant="destructive"
            disabled={!reason.trim()}
            onClick={() => save({ ...task, dropped: reason })}
          >
            Confirm drop
          </Button>
        </Field>
      )}
      <section className="flex flex-col gap-2 text-[13px] text-foreground/75">
        <h4 className="font-medium text-foreground">Activity</h4>
        {task.pr && <p>Atlas bot opened PR #{task.pr}.</p>}
        {task.session && <p>{task.session} claimed this item.</p>}
        {[...new Set(task.history ?? ['Atlas added this item.'])].map((entry) => (
          <p key={entry}>{entry}</p>
        ))}
      </section>
    </>
  )
}
