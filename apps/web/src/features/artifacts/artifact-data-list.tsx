'use client'

import { DatabaseIcon } from 'lucide-react'

import { dataSizeLabel } from '@dltech/atlas-client/artifacts'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'
import { cn } from '@dltech/atlas-ui/lib/utils'
import type { ArtifactDataEntry } from '@dltech/atlas-wire/web'

import { relativeTime } from '@/features/settings/data/personal/relative-time'

const ROW_KEYS = [0, 1, 2, 3]

export function ArtifactDataList({
  entries,
  selectedKey,
  onSelect,
}: {
  entries: readonly ArtifactDataEntry[]
  selectedKey: string | null
  onSelect: (key: string) => void
}) {
  return (
    <ul className="flex flex-col gap-0.5">
      {entries.map((entry) => (
        <li key={entry.key}>
          <button
            type="button"
            onClick={() => onSelect(entry.key)}
            aria-current={entry.key === selectedKey ? 'true' : undefined}
            className={cn(
              'flex w-full min-w-0 flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors',
              entry.key === selectedKey ? 'bg-muted' : 'hover:bg-muted/60',
            )}
          >
            <span className="truncate font-mono text-xs">{entry.key}</span>
            <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span>{dataSizeLabel(entry.size)}</span>
              <span>{relativeTime({ from: entry.updatedAt })}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function ArtifactDataSkeleton() {
  return (
    <div className="flex flex-col gap-2" role="presentation">
      {ROW_KEYS.map((key) => (
        <div key={key} className="flex flex-col gap-1.5 px-2 py-1.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2.5 w-20" />
        </div>
      ))}
    </div>
  )
}

export function NoArtifactData() {
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <DatabaseIcon />
        </EmptyMedia>
        <EmptyTitle>No data yet</EmptyTitle>
        <EmptyDescription>
          A key appears when the page calls window.atlas.storage.set with a value, or when an agent
          calls artifact_data for this artifact. Every visitor shares this store.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function NoArtifactDataMatches({ query }: { query: string }) {
  return (
    <p className="px-2 py-6 text-center text-xs text-muted-foreground">
      No keys match <span className="font-mono text-foreground">{query}</span>.
    </p>
  )
}
