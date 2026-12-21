import { ClockArrowDown } from 'lucide-react'

export function PolledTag() {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
      title="PR changes can take up to 5 min to appear"
    >
      <ClockArrowDown aria-hidden className="size-3.5" />
      Polled
    </span>
  )
}
