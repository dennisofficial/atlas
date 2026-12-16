import type { ReactNode } from 'react'

import { cn } from '#lib/utils'

export interface GuideStepsProps {
  children: ReactNode
  className?: string
}

export function GuideSteps({ children, className }: GuideStepsProps) {
  return (
    <div
      data-slot="guide-steps"
      className={cn(
        'flex flex-col gap-10 [counter-reset:guide-step]',
        '[&>:is(h2,h3)]:relative [&>:is(h2,h3)]:mt-0 [&>:is(h2,h3)]:ps-12 [&>:is(h2,h3)]:font-semibold',
        '[&>:is(h2,h3)]:before:absolute [&>:is(h2,h3)]:before:start-0 [&>:is(h2,h3)]:before:top-0',
        '[&>:is(h2,h3)]:before:flex [&>:is(h2,h3)]:before:size-7 [&>:is(h2,h3)]:before:items-center',
        '[&>:is(h2,h3)]:before:justify-center [&>:is(h2,h3)]:before:rounded-full [&>:is(h2,h3)]:before:border',
        '[&>:is(h2,h3)]:before:bg-muted [&>:is(h2,h3)]:before:text-sm [&>:is(h2,h3)]:before:font-normal',
        '[&>:is(h2,h3)]:before:content-[counter(guide-step)] [&>:is(h2,h3)]:[counter-increment:guide-step]',
        '[&>:not(:is(h2,h3))]:ps-12',
        className,
      )}
    >
      {children}
    </div>
  )
}
