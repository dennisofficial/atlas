import { ChevronRight, CircleDot, GitPullRequest, ListOrdered, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'
import { Field, FieldGroup, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { Textarea } from '@dltech/atlas-ui/components/textarea'
import { cn } from '@dltech/atlas-ui/lib/utils'
import type { Project, Task } from './fixtures/factories'
import { row } from './navigation'
import { Panel } from './panel'
import { Detail } from './task-detail'

export function move({
  tasks,
  task,
  neighbor,
}: {
  tasks: Task[]
  task: Task
  neighbor: Task
}): Task[] {
  return tasks.map((entry) => (entry === task ? neighbor : entry === neighbor ? task : entry))
}

function Editor({
  task,
  save,
  cancel,
}: {
  task: Task
  save: (next: Task) => void
  cancel: () => void
}) {
  const [draft, setDraft] = useState(task)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (draft.title.trim()) save({ ...draft, title: draft.title.trim() })
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="title">Title</FieldLabel>
          <Input
            id="title"
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.currentTarget.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="detail">What’s wrong?</FieldLabel>
          <Textarea
            id="detail"
            value={draft.detail}
            onChange={(event) => setDraft({ ...draft, detail: event.currentTarget.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="evidence">Evidence</FieldLabel>
          <Input
            id="evidence"
            placeholder="Path and line or example"
            value={draft.evidence ?? ''}
            onChange={(event) => setDraft({ ...draft, evidence: event.currentTarget.value })}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={cancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!draft.title.trim()}>
            {task.title ? 'Save changes' : 'Add item'}
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}

export function Backlog({
  project,
  change,
  job,
}: {
  project: Project
  change: (next: Project) => void
  job?: string
}) {
  const [filter, setFilter] = useState(job ?? '')
  const [add, setAdd] = useState(false)
  const [selected, setSelected] = useState<Task>()
  const names = project.settings.jobs
    .filter((item) => item.enabled || project.tasks.some((t) => t.job === item.name))
    .map((item) => item.name)
  const [chosen, setChosen] = useState(names[0] ?? '')
  const tasks = project.tasks.filter((task) => !task.dropped && (!filter || task.job === filter))
  const position = selected ? tasks.indexOf(selected) : -1
  const handleAdd = () => {
    setChosen(filter || names[0] || '')
    setAdd(true)
  }
  const handleMove = (neighbor: Task) => {
    if (selected)
      change({ ...project, tasks: move({ tasks: project.tasks, task: selected, neighbor }) })
  }
  const handleSave = (item: Task) => {
    const updated = {
      ...item,
      history: [
        selected ? 'You edited this item.' : 'You added this item.',
        ...new Set(item.history),
      ],
    }
    const next = selected
      ? project.tasks.map((task) => (task === selected ? updated : task))
      : [...project.tasks, updated]
    change({ ...project, tasks: next })
    setSelected(undefined)
    setAdd(false)
  }
  const handleClose = () => {
    setAdd(false)
    setSelected(undefined)
  }
  const addButton = (
    <Button size="sm" variant="outline" onClick={handleAdd}>
      <Plus data-icon="inline-start" />
      Add item
    </Button>
  )
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">
          Backlog
          {tasks.length > 0 && <span className="ms-2 text-foreground/70"> {tasks.length}</span>}
        </h2>
        <div className="flex max-w-full flex-wrap gap-2">
          {!job && !!project.tasks.length && (
            <NativeSelect
              className="max-w-44"
              size="sm"
              aria-label="Filter backlog by job"
              value={filter}
              onChange={(event) => setFilter(event.currentTarget.value)}
            >
              <NativeSelectOption value="">All jobs</NativeSelectOption>
              {names.map((name) => (
                <NativeSelectOption key={name}>{name}</NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          {tasks.length > 0 && addButton}
        </div>
      </div>
      {tasks.length > 0 ? (
        <ol className="divide-y divide-border/80">
          {tasks.map((task, index) => (
            <li key={`${task.title}-${index}`}>
              <button
                type="button"
                className={cn(row, 'min-h-11 py-2.5')}
                onClick={() => setSelected(task)}
              >
                <span className="w-3 text-center text-xs text-foreground/70 tabular-nums">
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1 sm:gap-0.5">
                  <span className="wrap-anywhere">{task.title}</span>
                  <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-foreground/70 empty:hidden">
                    {!job && task.job}
                    {task.session && (
                      <>
                        {!job && ' · '}
                        <span>Session: {task.session}</span>
                      </>
                    )}
                  </span>
                </span>
                {task.pr ? (
                  <span className="flex items-center gap-1.5 text-[13px]">
                    <GitPullRequest className="size-4 text-pr-open" />
                    <span className="hidden sm:inline">In review</span> #{task.pr}
                  </span>
                ) : task.session ? (
                  <span className="flex items-center gap-1.5 text-[13px]">
                    <CircleDot className="size-3.5 text-clay-400" />
                    In progress
                  </span>
                ) : null}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <Empty variant="outline">
          <EmptyHeader>
            <EmptyMedia>
              <ListOrdered className="size-5 text-foreground/70" />
            </EmptyMedia>
            <EmptyTitle>{filter && !job ? `No ${filter} items` : 'Nothing queued'}</EmptyTitle>
            <EmptyDescription>
              <span className="text-foreground/75">
                {filter && !job
                  ? 'Other jobs may have work waiting.'
                  : 'Atlas will add findings here. You can add one too.'}
              </span>
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {filter && !job ? (
              <Button variant="outline" onClick={() => setFilter('')}>
                Show all jobs
              </Button>
            ) : (
              addButton
            )}
          </EmptyContent>
        </Empty>
      )}
      {selected && (
        <Panel title={`Backlog · ${position + 1} of ${tasks.length}`} close={handleClose}>
          <Detail
            task={selected}
            save={handleSave}
            previous={tasks[position - 1]}
            next={tasks[position + 1]}
            shift={handleMove}
          >
            {(cancel) => <Editor task={selected} save={handleSave} cancel={cancel} />}
          </Detail>
        </Panel>
      )}
      {add && (
        <Panel title="Add backlog item" close={handleClose}>
          {!job && (
            <Field>
              <FieldLabel htmlFor="job">Job</FieldLabel>
              <NativeSelect
                id="job"
                value={chosen}
                onChange={(event) => setChosen(event.currentTarget.value)}
              >
                {names.map((name) => (
                  <NativeSelectOption key={name}>{name}</NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Editor
            task={{ title: '', detail: '', job: job ?? chosen }}
            save={(item) => handleSave({ ...item, job: job ?? chosen })}
            cancel={handleClose}
          />
        </Panel>
      )}
    </section>
  )
}
