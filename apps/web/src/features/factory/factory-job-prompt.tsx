'use client'

import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { EQueryState } from '@/lib/use-cloud-query'

import { useJobPrompt } from './data/factory-api'

function Prompt({ routineId }: { routineId: string }) {
  const query = useJobPrompt(routineId)
  if (query.state === EQueryState.Loading) {
    return (
      <div role="status" aria-label="Loading the prompt">
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }
  if (query.state === EQueryState.Failed) {
    return (
      <p role="alert" className="text-warning wrap-anywhere">
        {query.error.message}
      </p>
    )
  }
  return (
    <p className="max-h-80 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3 text-[13px] leading-relaxed whitespace-pre-wrap wrap-anywhere">
      {query.data}
    </p>
  )
}

export function FactoryJobPrompt({ routineId }: { routineId: string }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start max-md:min-h-11"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        What this job will be told
        <ChevronDown data-icon="inline-end" className={cn(open && 'rotate-180')} />
      </Button>
      <div id={id} className="flex flex-col gap-1.5">
        {open ? (
          <>
            <p className="text-xs text-foreground/70">
              The next run gets this, from the saved settings.
            </p>
            <Prompt routineId={routineId} />
          </>
        ) : null}
      </div>
    </div>
  )
}
