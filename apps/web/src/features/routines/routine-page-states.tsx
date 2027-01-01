'use client'

import { Repeat } from 'lucide-react'
import Link from 'next/link'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'

import { PageFrame } from '@/features/routines/parts/page-frame'
import { PageFailure, PageSkeleton } from '@/features/routines/parts/page-states'
import type { CloudApiError } from '@/lib/cloud-api'

const CRUMBS = [{ label: 'Routines' }] as const

export function RoutinePageLoading() {
  return (
    <PageFrame headingCrumb={false} crumbs={CRUMBS}>
      <PageSkeleton label="Loading the routine" />
    </PageFrame>
  )
}

export function RoutinePageFailure({
  error,
  onRetry,
}: {
  error: CloudApiError
  onRetry: () => void
}) {
  return (
    <PageFrame headingCrumb={false} crumbs={CRUMBS}>
      <PageFailure
        error={error}
        what="this routine"
        olderTitle="Routines aren’t available yet"
        onRetry={onRetry}
      />
    </PageFrame>
  )
}

export function RoutineGone() {
  return (
    <PageFrame headingCrumb={false} crumbs={CRUMBS}>
      <Empty variant="outline">
        <EmptyHeader>
          <EmptyMedia>
            <Repeat aria-hidden className="size-5 text-foreground/70" />
          </EmptyMedia>
          <EmptyTitle>This routine is gone</EmptyTitle>
          <EmptyDescription>
            It was deleted. Its sessions and backlog items stay in the project.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" nativeButton={false} render={<Link href="/routines" />}>
            All routines
          </Button>
        </EmptyContent>
      </Empty>
    </PageFrame>
  )
}
