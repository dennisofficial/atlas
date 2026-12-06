import { cn } from '@dltech/atlas-ui/lib/utils'

export function UnreadPill({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null
  return (
    <span
      role="img"
      aria-label={`${count} unread`}
      className={cn(
        'inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 font-mono text-[10px] leading-none font-semibold text-primary-foreground tabular-nums',
        className,
      )}
    >
      {count}
    </span>
  )
}
