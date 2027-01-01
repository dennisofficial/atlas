import { Bot, CalendarClock, Check, ChevronDown, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { Switch } from '@dltech/atlas-ui/components/switch'
import { Textarea } from '@dltech/atlas-ui/components/textarea'
import { cn } from '@dltech/atlas-ui/lib/utils'
import type { Job, Project, Settings } from './fixtures/factories'
export function Schedule({ job, change }: { job: Job; change: (job: Job) => void }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <NativeSelect
        aria-label={`${job.name} frequency`}
        value={job.frequency}
        onChange={(event) => change({ ...job, frequency: event.currentTarget.value })}
      >
        {['Every day', 'Weekdays', 'Mondays'].map((option) => (
          <NativeSelectOption key={option}>{option}</NativeSelectOption>
        ))}
      </NativeSelect>
      <Input
        aria-label={`${job.name} start time`}
        className="w-fit"
        value={job.time}
        required
        type="time"
        onChange={(event) => change({ ...job, time: event.currentTarget.value })}
      />
    </div>
  )
}

function JobRow({ job, change }: { job: Job; change: (job: Job) => void }) {
  const [expanded, setExpanded] = useState(false)
  const label = job.frequency === 'Every day' ? 'Daily' : job.frequency
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-1.5 max-sm:py-0">
      <Field
        orientation="horizontal"
        className="min-h-10 min-w-[9rem] flex-1 gap-3 sm:min-w-[15rem]"
      >
        <Switch
          aria-label={job.name}
          id={job.name}
          disabled={!!job.missing}
          checked={job.enabled}
          onCheckedChange={(enabled) => change({ ...job, enabled })}
        />
        <FieldLabel
          htmlFor={job.name}
          className="flex min-h-11 flex-col items-start justify-center gap-0.5"
        >
          <span className="wrap-anywhere">{job.name}</span>
          <span
            className={cn(
              'text-[13px] font-normal text-foreground/70 wrap-anywhere',
              (!expanded || !job.enabled) && 'max-sm:hidden',
            )}
          >
            {job.instructions}
          </span>
        </FieldLabel>
      </Field>
      {job.enabled && (
        <>
          <button
            type="button"
            className="flex items-center gap-1 text-[13px] text-foreground/75 sm:hidden"
            aria-label={`Edit ${job.name} schedule`}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {label} · {job.time}
            <ChevronDown className="size-3.5" />
          </button>
          <div className={cn(!expanded && 'max-sm:hidden', 'max-sm:pb-2')}>
            <Schedule job={job} change={change} />
          </div>
        </>
      )}
      {job.missing && <span className="text-[13px] text-foreground/70">Needs {job.missing}</span>}
    </div>
  )
}

function CustomJob({
  jobs,
  onClose,
  onCreate,
}: {
  jobs: Job[]
  onClose: () => void
  onCreate: (job: Job) => void
}) {
  const [name, setName] = useState('')
  const [instructions, setInstructions] = useState('')
  const duplicate = jobs.some((job) => job.name.toLowerCase() === name.trim().toLowerCase())
  return (
    <FieldGroup className="gap-3 rounded-lg border p-3">
      <Field>
        <FieldLabel htmlFor="name">Job name</FieldLabel>
        <Input
          id="name"
          value={name}
          aria-invalid={duplicate}
          onChange={(event) => setName(event.currentTarget.value)}
          placeholder="Billing checks"
        />
        {duplicate && <p className="text-xs text-warning">That job already exists.</p>}
      </Field>
      <Field>
        <FieldLabel htmlFor="instructions">Instructions</FieldLabel>
        <Textarea
          id="instructions"
          value={instructions}
          onChange={(event) => setInstructions(event.currentTarget.value)}
          placeholder="What should Atlas check on each run?"
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="outline"
          type="button"
          disabled={duplicate || !name.trim() || !instructions.trim()}
          onClick={() =>
            onCreate({
              name: name.trim(),
              instructions: instructions.trim(),
              custom: true,
              enabled: true,
              frequency: 'Every day',
              time: '09:00',
            })
          }
        >
          Add job
        </Button>
      </div>
    </FieldGroup>
  )
}

export function Setup({
  project,
  cancel,
  save,
}: {
  project: Project
  cancel: () => void
  save: (settings: Settings) => void
}) {
  const [draft, setDraft] = useState(project.settings)
  const [custom, setCustom] = useState(false)
  const [limit, setLimit] = useState(String(draft.limit))
  const count = draft.jobs.filter((job) => job.enabled).length
  const locked = project.id === 'northwind'
  return (
    <form
      className="flex flex-col gap-4 max-sm:gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!custom && (count || !project.off)) save({ ...draft, limit: Number(limit) })
      }}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-medium tracking-tight">
          {project.off ? `Set up Factory for ${project.name}` : 'Factory settings'}
        </h2>
        <p className="text-foreground/75">Each job opens small PRs on its own schedule.</p>
      </div>
      <FieldSet className="gap-1.5">
        <FieldLegend className="w-full" variant="label">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Jobs <span className="text-foreground/70">· {count} on</span>
            </span>
            <span className="flex items-center gap-1.5 text-xs font-normal text-foreground/70">
              <CalendarClock className="size-3.5" />
              New York time
            </span>
          </span>
        </FieldLegend>
        <div className="divide-y divide-border/80 border-y">
          {draft.jobs.map((job) => (
            <JobRow
              key={job.name}
              job={job}
              change={(next) =>
                setDraft({
                  ...draft,
                  jobs: draft.jobs.map((entry) => (entry === job ? next : entry)),
                })
              }
            />
          ))}
        </div>
        {custom ? (
          <CustomJob
            jobs={draft.jobs}
            onClose={() => setCustom(false)}
            onCreate={(job) => {
              setDraft({ ...draft, jobs: [...draft.jobs, job] })
              setCustom(false)
            }}
          />
        ) : (
          <Button
            size="sm"
            type="button"
            variant="ghost"
            className="self-start"
            onClick={() => setCustom(true)}
          >
            <Plus data-icon="inline-start" />
            Custom job
          </Button>
        )}
      </FieldSet>
      <FieldSet className="gap-2.5">
        <FieldLegend variant="label">Shared across jobs</FieldLegend>
        {Object.entries(draft.autoMerge).map(([repo, auto]) => (
          <Field key={repo} orientation="horizontal" className="flex-wrap justify-between">
            <FieldLabel className="flex-col items-start gap-0.5" htmlFor={repo}>
              Merge policy{' '}
              <span className="text-[13px] font-normal text-foreground/70">{repo}</span>
            </FieldLabel>
            <NativeSelect
              disabled={locked}
              id={repo}
              value={auto ? 'auto' : 'manual'}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  autoMerge: { ...draft.autoMerge, [repo]: event.currentTarget.value === 'auto' },
                })
              }
            >
              <NativeSelectOption value="manual">I’ll merge</NativeSelectOption>
              <NativeSelectOption value="auto">Auto-merge after checks</NativeSelectOption>
            </NativeSelect>
          </Field>
        ))}
        {locked && (
          <p className="text-xs text-foreground/70">
            {project.name} requires a person to merge each pull request.
          </p>
        )}
        <Field orientation="horizontal" className="justify-between gap-3">
          <FieldLabel htmlFor="limit" className="flex-col items-start gap-0.5">
            Open work limit{' '}
            <span className="text-[13px] font-normal text-foreground/70">
              Includes work in progress and open PRs.
            </span>
          </FieldLabel>
          <Input
            type="number"
            id="limit"
            className="w-20"
            min={1}
            required
            value={limit}
            onChange={(event) => setLimit(event.currentTarget.value)}
          />
        </Field>
        <p className="flex items-center justify-between gap-2 font-medium">
          Publishes as{' '}
          <span className="flex items-start gap-1.5 font-normal">
            <Bot className="mt-0.5 size-4" />
            Atlas bot
          </span>
        </p>
      </FieldSet>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4 max-sm:pt-2">
        {count === 0 && (
          <span className="me-auto text-xs text-warning">
            {project.off ? 'Turn on a job first.' : 'All jobs will be paused.'}
          </span>
        )}
        <Button variant="ghost" type="button" onClick={cancel}>
          {project.off ? 'Not now' : 'Cancel'}
        </Button>
        <Button type="submit" disabled={custom || (!!project.off && !count)}>
          <Check data-icon="inline-start" />
          {project.off ? 'Turn on factory' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
