import type { BacklogListOutput } from '@dltech/atlas-protocol'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'

export const BACKLOG_LIST_CLASS =
  'divide-y divide-border overflow-hidden rounded-xl border border-border'

const SKELETON_ROWS = [0, 1, 2]

export type BacklogListScope = {
  projectId: string
  routineId: string | null | undefined
  search: string
}

export function BacklogListSkeleton() {
  return (
    <div className={BACKLOG_LIST_CLASS}>
      {SKELETON_ROWS.map((row) => (
        <div key={row} className="flex items-center justify-between gap-4 px-3 py-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

export function BacklogCutNote({ list: { items, total } }: { list: BacklogListOutput }) {
  if (total <= items.length) return null
  return (
    <p className="text-xs text-muted-foreground">
      These are the first {items.length} of {total} items. Search to find the others.
    </p>
  )
}
