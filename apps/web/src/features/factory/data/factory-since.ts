'use client'

import { useState } from 'react'

import { factoryVisitFrom, factoryVisitOf } from '@dltech/atlas-client/factory'

const VISIT_KEY = 'atlas:factory-visit'

export const readFactorySince = (now: number): string | null => {
  try {
    const stored = factoryVisitFrom(window.localStorage.getItem(VISIT_KEY))
    const visit = factoryVisitOf({ stored, now })
    window.localStorage.setItem(VISIT_KEY, JSON.stringify(visit))
    return visit.since
  } catch {
    return null
  }
}

export function useFactorySince(): string | null {
  const [since] = useState(() =>
    typeof window === 'undefined' ? null : readFactorySince(Date.now()),
  )
  return since
}
