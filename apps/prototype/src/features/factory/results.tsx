import { ChevronRight, GitMerge } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { cn } from '@dltech/atlas-ui/lib/utils'
import type { Metric, Project } from './fixtures/factories'
import { row } from './navigation'
import { Panel } from './panel'

export function Shipped({ items }: { items: Project['shipped'] }) {
  const [selected, setSelected] = useState<Project['shipped'][number]>()
  if (!items.length) return null
  return (
    <section className="flex flex-col gap-1">
      <h2 className="font-medium">Shipped since your last visit</h2>
      <ul>
        {items.map((item) => (
          <li key={item.pr}>
            <button
              className={cn(row, 'min-h-9 py-1.5')}
              type="button"
              onClick={() => setSelected(item)}
            >
              <GitMerge className="size-4 shrink-0 text-pr-merged" />
              <span className="flex-1">{item.title}</span>
              <span className="text-[13px] text-foreground/75 tabular-nums">#{item.pr}</span>
              <span className="hidden w-14 text-end text-xs text-foreground/70 sm:block">
                {item.age}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {selected && (
        <Panel title={`Pull request #${selected.pr}`} close={() => setSelected(undefined)}>
          <span className="flex items-center gap-2 text-[13px] text-foreground/75">
            <GitMerge className="size-4 text-pr-merged" />
            Merged {selected.age} · Atlas bot · {selected.job}
          </span>
          <h3 className="font-medium">{selected.title}</h3>
          <p>{selected.detail}</p>
        </Panel>
      )}
    </section>
  )
}

function Trend({ points }: { points: number[] }) {
  const high = Math.max(...points)
  const range = high - Math.min(...points)
  const coords = points.map(
    (value, i) =>
      `${3 + (76 * i) / (points.length - 1)},${range ? 3 + (17 * (high - value)) / range : 12}`,
  )
  return (
    <svg
      className="h-6 w-20 shrink-0 max-sm:w-14"
      fill="none"
      viewBox="0 0 82 24"
      role="img"
      aria-label={`Trend over ${points.length} readings: ${points.join(', ')}`}
    >
      <polyline
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
        points={coords.join(' ')}
      />
      <circle cx={79} cy={coords.at(-1)?.split(',')[1]} r={2.6} fill="currentColor" />
    </svg>
  )
}

export function Reading({ metric }: { metric: Metric }) {
  const current = metric.points.at(-1)
  const previous = metric.points.at(-2)
  if (current === undefined)
    return <span className="text-xs text-foreground/70">No readings yet</span>
  const delta = previous === undefined ? undefined : Number((current - previous).toFixed(2))
  return (
    <span className="flex items-center gap-2 tabular-nums sm:gap-4">
      <span className="text-base font-medium">
        {current}
        {metric.unit && (
          <span className="text-[13px] font-normal text-foreground/75"> {metric.unit}</span>
        )}
      </span>
      {delta !== undefined && (
        <span
          className={cn(
            'flex items-center gap-2 text-[13px] sm:gap-4',
            delta === 0 ? 'text-foreground/70' : delta < 0 ? 'text-success' : 'text-warning',
          )}
        >
          <span className="min-w-7 text-end sm:min-w-10">
            {delta > 0 ? '+' : delta < 0 ? '−' : ''}
            {Math.abs(delta)}
          </span>
          <Trend points={metric.points} />
        </span>
      )}
    </span>
  )
}

export function Jobs({ project, href }: { project: Project; href: string }) {
  const enabled = project.settings.jobs.filter(
    (job) =>
      job.enabled ||
      project.tasks.some((t) => t.job === job.name) ||
      project.metrics.some((metric) => metric.job === job.name),
  )
  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Jobs</h2>
        {!!project.metrics.length && (
          <span className="text-xs text-foreground/70">Change from previous reading</span>
        )}
      </div>
      <ul className="divide-y divide-border/80">
        {enabled.map((job) => {
          const kpi = project.metrics.find((metric) => metric.job === job.name)
          const failed = project.failed && job.name === 'Dependencies'
          return (
            <li key={job.name}>
              <Link
                href={`${href}&job=${encodeURIComponent(job.name)}`}
                className={cn(row, 'min-h-12 justify-between gap-2 py-2')}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
                  <span className="w-full shrink-0 wrap-anywhere sm:w-32">{job.name}</span>
                  <span className="text-[13px] text-foreground/70">
                    {kpi?.name ?? (job.enabled ? `${job.frequency} at ${job.time}` : 'Paused')}
                    {failed && ' · Yesterday'}
                  </span>
                </span>
                {kpi ? (
                  <Reading metric={kpi} />
                ) : (
                  <span className="text-xs text-foreground/70">No readings yet</span>
                )}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
