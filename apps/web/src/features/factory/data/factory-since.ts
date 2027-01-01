'use client'

import { useVisitSince } from '@/features/routine-parts/use-visit-since'

export const FACTORY_VISIT_KEY = 'atlas:factory-visit'

export function useFactorySince(): string | null {
  return useVisitSince(FACTORY_VISIT_KEY)
}
