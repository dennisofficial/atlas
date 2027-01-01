'use client'

import { PageFailure, PageSkeleton } from '@/features/routines/parts/page-states'
import type { CloudApiError } from '@/lib/cloud-api'

export function FactorySkeleton() {
  return <PageSkeleton label="Loading the factory" />
}

export function FactoryFailure(props: { error: CloudApiError; what: string; onRetry: () => void }) {
  return <PageFailure {...props} olderTitle="Factory isn’t available yet" />
}
