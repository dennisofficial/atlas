'use client'

import { CalendarClock, Play } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'

export function PageHeading({
  name,
  scheduleLine,
  runDisabled,
  onEdit,
  onRun,
}: {
  name: string
  scheduleLine: string
  runDisabled: boolean
  onEdit: () => void
  onRun: () => void
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-xl font-medium tracking-tight wrap-anywhere">{name}</h1>
        <p className="flex items-center gap-1.5 text-[13px] text-foreground/75">
          <CalendarClock aria-hidden className="size-4 shrink-0" />
          {scheduleLine}
        </p>
      </div>
      <div className="flex items-center gap-2 max-sm:w-full">
        <Button variant="outline" className="max-md:min-h-11" onClick={onEdit}>
          Edit
        </Button>
        <Button
          variant="outline"
          className="max-md:min-h-11"
          disabled={runDisabled}
          onClick={onRun}
        >
          <Play data-icon="inline-start" />
          Run now
        </Button>
      </div>
    </section>
  )
}
