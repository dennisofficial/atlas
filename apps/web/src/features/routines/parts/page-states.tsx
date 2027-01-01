'use client'

import { CircleAlert, RefreshCw } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'

import type { CloudApiError } from '@/lib/cloud-api'

const ROWS = [0, 1, 2]

export const isOlderApi = (error: CloudApiError): boolean =>
  error.status === 404 && /procedure/i.test(error.message)

export function PageSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-8">
      <Skeleton className="h-32 w-full rounded-xl" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        {ROWS.map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </div>
    </div>
  )
}

export function PageFailure({
  error,
  what,
  olderTitle,
  onRetry,
}: {
  error: CloudApiError
  what: string
  olderTitle: string
  onRetry: () => void
}) {
  const older = isOlderApi(error)
  return (
    <Empty variant="outline" role="alert">
      <EmptyHeader>
        <EmptyMedia>
          <CircleAlert aria-hidden className="size-5 text-warning" />
        </EmptyMedia>
        <EmptyTitle>{older ? olderTitle : `Couldn’t load ${what}`}</EmptyTitle>
        <EmptyDescription>
          {older
            ? 'Atlas Cloud is older than this page. Try again after it updates.'
            : error.message}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" className="max-md:min-h-11" onClick={onRetry}>
          <RefreshCw data-icon="inline-start" />
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  )
}
