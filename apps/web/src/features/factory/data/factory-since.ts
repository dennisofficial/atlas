'use client'

import { useState } from 'react'

import { pageVisitFrom, pageVisitOf } from '@dltech/atlas-client/routines'

const VISIT_KEY = 'atlas:factory-visit'

export const readFactorySince = (now: number): string | null => {
  try {
    const stored = pageVisitFrom(window.localStorage.getItem(VISIT_KEY))
    const visit = pageVisitOf({ stored, now })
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
