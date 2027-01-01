import { CalendarClock, Play } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import { Switch } from '@dltech/atlas-ui/components/switch'
import { Textarea } from '@dltech/atlas-ui/components/textarea'
import { Backlog } from './backlog'
import { Decisions } from './decisions'
import type { Job, Project } from './fixtures/factories'
import { Panel } from './panel'
import { Reading, Shipped } from './results'
import { Runs, Status } from './runs'
import { Schedule } from './setup'

export function JobDetail({
  job,
  project,
  change,
  zone = 'New York',
}: {
  job: Job
  project: Project
  change: (p: Project) => void
  zone?: string
}) {
  const [editing, setEditing] = useState<Job>()
  const [history, setHistory] = useState(false)
  const questions = project.questions.filter((q) => q.job === job.name)
  const shipped = project.shipped.filter((entry) => entry.job === job.name)
  const metrics = project.metrics.filter((metric) => metric.job === job.name).slice(0, 3)
  const handleSave = (updated: Job) => {
    const jobs = project.settings.jobs.map((entry) =>
      entry.name === updated.name ? updated : entry,
    )
    change({ ...project, settings: { ...project.settings, jobs } })
    setEditing(undefined)
  }
  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-medium tracking-tight wrap-anywhere">{job.name}</h1>
          <button
            type="button"
            className="flex items-center gap-1.5 text-[13px] text-foreground/75 hover:underline"
            onClick={() => setEditing(job)}
          >
            <CalendarClock className="size-4" />
            {job.enabled ? `${job.frequency} at ${job.time} · ${zone}` : 'Paused'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setEditing(job)}>
            Edit
          </Button>
          <Button
            variant="outline"
            disabled={project.working === job.name}
            onClick={() => change({ ...project, working: job.name })}
          >
            <Play data-icon="inline-start" />
            Run now
          </Button>
        </div>
      </section>
      <Decisions project={project} change={change} questions={questions} />
      {(project.working === job.name || (job.name === 'Dependencies' && project.failed)) && (
        <Status job={job.name} project={project} change={change} onRuns={() => setHistory(true)} />
      )}
      <Shipped items={shipped} />
      <section className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-medium">KPIs</h2>
          {!!metrics.length && (
            <span className="text-xs text-foreground/70">Change from previous reading</span>
          )}
        </div>
        {metrics.length ? (
          <ul className="divide-y divide-border/80">
            {metrics.map((metric) => (
              <li key={metric.name} className="flex min-h-11 items-center justify-between gap-3">
                <span>{metric.name}</span>
                <Reading metric={metric} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-foreground/70">No readings yet. The job can track up to three KPIs.</p>
        )}
      </section>
      <Backlog project={project} change={change} job={job.name} />
      <Runs project={project} job={job.name} />
      {history && (
        <Panel title="Run history" close={() => setHistory(false)}>
          <Runs project={project} job={job.name} />
        </Panel>
      )}
      {editing && (
        <Panel title={`Edit ${job.name}`} close={() => setEditing(undefined)}>
          <label htmlFor="enabled" className="flex min-h-11 items-center justify-between">
            Enabled
            <Switch
              id="enabled"
              checked={editing.enabled}
              onCheckedChange={(enabled) => setEditing({ ...editing, enabled })}
            />
          </label>
          <p>Schedule · {zone}</p>
          <Schedule job={editing} change={setEditing} />
          <label htmlFor="instructions" className="flex flex-col gap-2">
            Instructions
            <Textarea
              id="instructions"
              value={editing.instructions}
              onChange={(event) =>
                setEditing({ ...editing, instructions: event.currentTarget.value })
              }
            />
          </label>
          <Button
            disabled={!editing.time || !editing.instructions.trim()}
            onClick={() => handleSave(editing)}
          >
            Save changes
          </Button>
        </Panel>
      )}
    </>
  )
}
