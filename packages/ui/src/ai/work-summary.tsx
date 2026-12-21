import { Children, type ReactNode } from 'react'
import { CircleXIcon, LoaderCircleIcon } from 'lucide-react'

import { Trace } from '#components/trace'
import { Step } from './internal/step-plain'

export interface WorkSummaryProps {
  title?: ReactNode
  duration: string
  running?: boolean
  summary?: string
  live?: string
  failures?: number
  hint?: string
  defaultOpen?: boolean
  children: ReactNode
}

interface TitleInput {
  duration: string
  running: boolean
}

export function workSummaryTitle({ duration, running }: TitleInput): string {
  return running ? `Working for ${duration}` : `Worked for ${duration}`
}

function FailureCount({ failures }: { failures: number }) {
  return (
    <span
      role="img"
      aria-label={`${failures} failed`}
      className="flex items-center gap-1 text-destructive"
    >
      <CircleXIcon className="size-3.5" />
      {failures}
    </span>
  )
}

export function WorkSummary({
  title,
  duration,
  running = false,
  summary,
  live,
  failures,
  hint,
  defaultOpen,
  children,
}: WorkSummaryProps) {
  const description = running ? (hint ?? live ?? summary) : summary
  return (
    <div
      data-slot="work-summary"
      className="grid grid-cols-[minmax(0,auto)_1fr] transition-[grid-template-columns] duration-200 motion-reduce:transition-none has-[[aria-expanded=true]]:grid-cols-[minmax(0,auto)_0fr]"
    >
      <div
        data-slot="work-summary-surface"
        className="min-w-0 rounded-[1.125rem] bg-foreground/[0.03] px-3 py-2 transition-[border-radius] duration-200 motion-reduce:transition-none has-[[aria-expanded=true]]:rounded-xl"
      >
        <Trace>
          <Step
            icon={running ? <LoaderCircleIcon className="animate-spin" /> : undefined}
            title={title ?? workSummaryTitle({ duration, running })}
            description={description === '' ? undefined : description}
            status={running ? 'running' : undefined}
            trailing={
              failures !== undefined && failures > 0 ? (
                <FailureCount failures={failures} />
              ) : undefined
            }
            {...(defaultOpen === undefined ? { autoOpen: running } : { defaultOpen })}
            contentClassName="flex flex-col contain-inline-size *:not-has-[>[data-slot=tool-line]]:py-1.5 **:data-[slot=tool-line]:-ml-2"
          >
            {Children.count(children) > 0 ? children : undefined}
          </Step>
        </Trace>
      </div>
    </div>
  )
}
