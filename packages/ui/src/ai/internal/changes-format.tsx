import { cn } from '#lib/utils'
import { formatCount } from './changes-math'

const MINUS = '−'

export function Counts({
  added,
  removed,
  className,
}: {
  added: number
  removed: number
  className?: string
}) {
  if (added <= 0 && removed <= 0) return null
  return (
    <span
      data-change-counts
      className={cn('flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums', className)}
    >
      {added > 0 ? <span className="text-diff-add-foreground">+{formatCount(added)}</span> : null}
      {removed > 0 ? (
        <span className="text-diff-remove-foreground">
          {MINUS}
          {formatCount(removed)}
        </span>
      ) : null}
    </span>
  )
}
