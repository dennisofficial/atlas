import { Children, type ReactNode } from 'react'
import { LoaderCircleIcon } from 'lucide-react'

import { Trace } from '#components/trace'
import { Step } from './internal/step'

export interface WorkSummaryProps {
  duration: string
  running?: boolean
  stepCount?: number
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

function stepCountLabel(stepCount: number | undefined): string | undefined {
  if (stepCount === undefined) return undefined
  return stepCount === 1 ? '1 step' : `${stepCount} steps`
}

export function WorkSummary({
  duration,
  running = false,
  stepCount,
  hint,
  defaultOpen,
  children,
}: WorkSummaryProps) {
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
            title={workSummaryTitle({ duration, running })}
            description={running && hint !== undefined ? hint : stepCountLabel(stepCount)}
            status={running ? 'running' : undefined}
            autoOpen={defaultOpen === undefined ? running : undefined}
            defaultOpen={defaultOpen}
            contentClassName="flex flex-col contain-inline-size *:not-has-[>[data-slot=tool-line]]:py-1.5 **:data-[slot=tool-line]:-ml-2"
          >
            {Children.count(children) > 0 ? children : undefined}
          </Step>
        </Trace>
      </div>
    </div>
  )
}
