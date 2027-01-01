'use client'

import { ChevronRight } from 'lucide-react'

import type { RoutineFact } from '@dltech/atlas-client/routines'

export function RoutinePromptDetails({
  facts,
  prompt,
}: {
  facts: readonly RoutineFact[]
  prompt: string
}) {
  return (
    <details className="group/details">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground group-open/details:rotate-90"
        />
        Prompt and details
      </summary>
      <div className="flex flex-col gap-4 pt-2">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5">
          {facts.map(({ label, value }) => (
            <div key={label} className="col-span-full grid grid-cols-subgrid items-baseline">
              <dt className="text-foreground/70">{label}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="max-h-80 overflow-y-auto rounded-xl border border-border bg-card/35 p-4 leading-relaxed whitespace-pre-wrap wrap-anywhere">
          {prompt}
        </p>
        <p className="text-[13px] text-foreground/70">
          Run now starts immediately, off schedule, and leaves the next run where it is.
        </p>
      </div>
    </details>
  )
}
