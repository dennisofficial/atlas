'use client'

import { useVisitSince } from '@/features/routines/parts/use-visit-since'

export const FACTORY_VISIT_KEY = 'atlas:factory-visit'

export function useFactorySince(): string | null {
  return useVisitSince(FACTORY_VISIT_KEY)
}
