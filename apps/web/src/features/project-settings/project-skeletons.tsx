import type { ReactNode } from 'react'

import { CardRow } from '@dltech/atlas-ui/components/card'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'
import { Line } from '@/features/settings/skeletons/primitives'

import { SettingsRow, SettingsSection } from '@/features/settings/settings-layout'

const BUTTON = 'h-7 rounded-lg'

function RowSkeleton({
  stacked = false,
  lines = 1,
  children,
}: {
  stacked?: boolean
  lines?: number
  children?: ReactNode
}) {
  return (
    <SettingsRow
      title={<Line width="w-36" />}
      description={
        lines === 0 ? undefined : (
          <div className="flex flex-col">
            {Array.from({ length: lines }, (_, index) => (
              <Line key={index} width={index === 0 ? 'w-full max-w-prose' : 'w-1/2 max-w-sm'} />
            ))}
          </div>
        )
      }
      {...(stacked ? { children } : { control: children })}
    />
  )
}

const FIELD = <Skeleton className="h-8 w-full rounded-lg" />

export function ProjectOverviewSkeleton() {
  return (
    <>
      <SettingsSection>
        <RowSkeleton>{FIELD}</RowSkeleton>
        <RowSkeleton>
          <Skeleton className="size-8 shrink-0 rounded-md" />
          <Skeleton className={`${BUTTON} w-20`} />
        </RowSkeleton>
        <RowSkeleton lines={0}>{FIELD}</RowSkeleton>
        <RowSkeleton>
          <Skeleton className="h-5 w-40" />
        </RowSkeleton>
        <RowSkeleton>{FIELD}</RowSkeleton>
        <RowSkeleton>{FIELD}</RowSkeleton>
        <RowSkeleton stacked>
          <Skeleton className={`${BUTTON} w-40 self-start`} />
        </RowSkeleton>
      </SettingsSection>
      <SettingsSection title="Danger zone" tone="destructive">
        <RowSkeleton>
          <Skeleton className={`${BUTTON} w-28`} />
        </RowSkeleton>
      </SettingsSection>
    </>
  )
}

export function SandboxPageSkeleton() {
  return (
    <>
      <SettingsSection title="Size">
        <CardRow>
          <Skeleton className="h-16 w-full rounded-lg" />
        </CardRow>
      </SettingsSection>
      <SettingsSection title="Disk">
        <CardRow>
          <Skeleton className="h-9 w-full rounded-lg" />
        </CardRow>
      </SettingsSection>
      <SettingsSection title="Setup script">
        <RowSkeleton stacked lines={0}>
          <Skeleton className="h-32 w-full rounded-lg" />
        </RowSkeleton>
      </SettingsSection>
    </>
  )
}

export function PullRequestsSkeleton() {
  return (
    <SettingsSection title="Comment edits">
      <RowSkeleton stacked lines={2}>
        {FIELD}
      </RowSkeleton>
      <RowSkeleton stacked lines={2}>
        {FIELD}
      </RowSkeleton>
    </SettingsSection>
  )
}

export function McpPageSkeleton() {
  return (
    <SettingsSection
      title="Servers"
      actions={
        <>
          <Skeleton className={`${BUTTON} w-40`} />
          <Skeleton className={`${BUTTON} w-24`} />
        </>
      }
    >
      {[0, 1].map((key) => (
        <CardRow key={key} className="flex-row items-center">
          <Skeleton className="size-8 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex h-5 items-center gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3.5 w-20" />
            </div>
            <Skeleton className="my-0.5 h-3.5 w-64 max-w-full" />
          </div>
          <Skeleton className="h-[18px] w-8 rounded-full" />
          <Skeleton className="size-7 rounded-lg" />
        </CardRow>
      ))}
    </SettingsSection>
  )
}
