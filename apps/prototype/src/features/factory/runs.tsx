import {
  AlertCircle,
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  History,
  Play,
  RotateCcw,
} from 'lucide-react'
import { useState } from 'react'
import { Button } from '@dltech/atlas-ui/components/button'
import { cn } from '@dltech/atlas-ui/lib/utils'
import type { Project } from './fixtures/factories'
import { nextRun, row } from './navigation'

export function Runs({ project, job }: { project: Project; job?: string }) {
  const [open, setOpen] = useState<string | undefined>(
    project.failed ? 'Dependencies-Today · 08:00' : undefined,
  )
  const history = project.fresh
    ? []
    : project.settings.jobs.filter(
        (entry) => !entry.custom && (entry.enabled || entry.name === job),
      )
  const entries = [
    ...(project.working
      ? [
          {
            job: project.working,
            at: 'Just now',
            description: 'Session started. Checking the backlog.',
            failed: false,
          },
        ]
      : []),
    ...history
      .flatMap((entry) =>
        ['Today', 'Yesterday'].map((day) => {
          const failed =
            !!(project.failed || project.retry) && entry.name === 'Dependencies' && day === 'Today'
          const shipped = project.shipped.find((item) => item.job === entry.name)
          const pending = project.questions.find((q) => q.job === entry.name)
          const latest = shipped
            ? `Merged #${shipped.pr} · ${shipped.title}.`
            : (pending?.title ?? 'No new findings.')
          return {
            job: entry.name,
            at: `${day} · ${entry.time}`,
            description: failed
              ? 'The package registry timed out. No changes or new readings.'
              : day === 'Today'
                ? latest
                : 'Reviewed open work. No changes.',
            failed,
          }
        }),
      )
      .sort((a, b) =>
        a.at.split(' ')[0] === b.at.split(' ')[0]
          ? b.at.localeCompare(a.at)
          : a.at.localeCompare(b.at),
      ),
  ].filter((entry) => !job || entry.job === job)
  return (
    <section className="flex flex-col gap-2">
      {job && <h2 className="font-medium">Recent runs</h2>}
      {entries.length === 0 && (
        <p className="flex items-center gap-2 text-foreground/75">
          <Clock3 className="size-4" />
          No runs yet. First check: {nextRun(project)}.
        </p>
      )}
      <ul className="divide-y divide-border/80">
        {entries.map((entry) => {
          const id = `${entry.job}-${entry.at}`
          const running = entry.at === 'Just now'
          return (
            <li key={id}>
              <button
                type="button"
                className={cn(row, 'min-h-11 py-2')}
                onClick={() => setOpen(open === id ? undefined : id)}
                aria-expanded={open === id}
              >
                {entry.failed ? (
                  <AlertCircle className="size-4 text-warning" />
                ) : running ? (
                  <Play className="size-4" />
                ) : (
                  <Check className="size-4 text-success" />
                )}
                <span className="flex flex-1 flex-col gap-0.5">
                  {!job && entry.job}
                  <span className="text-[13px] text-foreground/75">{entry.at}</span>
                </span>
                <span className="text-[13px]">
                  {entry.failed ? 'Failed' : running ? 'Running' : 'Completed'}
                </span>
                <ChevronDown className="size-4 text-muted-foreground" />
              </button>
              {open === id && <p className="ms-7 pb-3 text-foreground/75">{entry.description}</p>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function Status({
  project,
  change,
  onRuns,
  job,
}: {
  project: Project
  change: (project: Project) => void
  onRuns: () => void
  job?: string
}) {
  const failed = project.failed && (!job || job === 'Dependencies')
  const working = project.working && (!job || job === project.working)
  const fresh = project.fresh
  const title = failed
    ? 'Dependencies failed at 08:00'
    : working
      ? `${project.working} is running`
      : fresh
        ? 'Factory is on'
        : 'Nothing needs your attention'
  const description = failed
    ? 'The package registry timed out. The backup client update is back in the backlog. No PR was opened.'
    : working
      ? 'The session is checking for new work. Your schedule hasn’t changed.'
      : fresh
        ? `First run: ${nextRun(project)}.`
        : 'No decisions waiting and nothing shipped since your last visit.'
  return (
    <section
      className="flex flex-col gap-3 rounded-xl border bg-card/35 p-4 sm:p-5"
      aria-live="polite"
    >
      <h2 className="flex items-center gap-2 text-[17px] font-medium tracking-tight">
        {failed ? (
          <AlertCircle className="size-5 text-warning" />
        ) : working ? (
          <Play className="size-4" />
        ) : (
          <CircleCheck className="size-5 text-success" />
        )}
        {title}
      </h2>
      <p className="text-foreground/75">{description}</p>
      <div className="flex flex-wrap items-center gap-2">
        {failed && (
          <Button
            onClick={() =>
              change({ ...project, failed: false, retry: true, working: 'Dependencies' })
            }
          >
            <RotateCcw data-icon="inline-start" />
            Retry job
          </Button>
        )}
        <Button variant="outline" onClick={onRuns}>
          <History data-icon="inline-start" />
          {failed ? 'View failed run' : 'View runs'}
        </Button>
        {!failed && !fresh && !working && !job && (
          <span className="text-[13px] text-foreground/70">Next run · {nextRun(project)}</span>
        )}
      </div>
    </section>
  )
}
