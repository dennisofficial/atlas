'use client'

import { Button } from '@dltech/atlas-ui/components/button'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { type CloudQuery, EQueryState } from '@/lib/use-cloud-query'

export const hasRefreshFailed = (query: CloudQuery<unknown>): boolean =>
  query.state === EQueryState.Ready && query.refreshError !== undefined

export function FactoryStaleNotice({
  queries,
  words = 'This page could not be refreshed.',
  className,
}: {
  queries: readonly CloudQuery<unknown>[]
  words?: string
  className?: string
}) {
  const failed = queries.filter(hasRefreshFailed)
  if (failed.length === 0) return null
  return (
    <div
      role="alert"
      className={cn('flex flex-wrap items-center justify-between gap-2 text-sm', className)}
    >
      <p className="text-warning">{words}</p>
      <Button
        size="sm"
        variant="outline"
        className="max-md:min-h-11"
        onClick={() => {
          for (const query of failed) query.reload()
        }}
      >
        Try again
      </Button>
    </div>
  )
}
