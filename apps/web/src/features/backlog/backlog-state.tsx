import { BACKLOG_STATE_WORD } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import { cn } from '@dltech/atlas-ui/lib/utils'

const TONES: Record<EBacklogState, { dot: string; word: string }> = {
  [EBacklogState.Found]: { dot: 'bg-muted-foreground/40', word: 'text-muted-foreground' },
  [EBacklogState.InProgress]: { dot: 'bg-clay-500', word: 'text-clay-600 dark:text-clay-400' },
  [EBacklogState.InReview]: { dot: 'bg-blue-500', word: 'text-blue-600 dark:text-blue-400' },
  [EBacklogState.NeedsDecision]: {
    dot: 'bg-amber-500',
    word: 'text-amber-600 dark:text-amber-400',
  },
  [EBacklogState.Shipped]: { dot: 'bg-green-600', word: 'text-green-700 dark:text-green-400' },
  [EBacklogState.Dropped]: { dot: 'bg-border', word: 'text-muted-foreground' },
}

export function BacklogStateWord({
  state,
  className,
}: {
  state: EBacklogState
  className?: string
}) {
  const tone = TONES[state]
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', tone.word, className)}>
      <span className={cn('size-1.5 shrink-0 rounded-full', tone.dot)} aria-hidden />
      {BACKLOG_STATE_WORD[state]}
    </span>
  )
}
