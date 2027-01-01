'use client'

import { useState } from 'react'

import { pageVisitFrom, pageVisitOf } from '@dltech/atlas-client/routines'

export const readVisitSince = ({ key, now }: { key: string; now: number }): string | null => {
  try {
    const stored = pageVisitFrom(window.localStorage.getItem(key))
    const visit = pageVisitOf({ stored, now })
    window.localStorage.setItem(key, JSON.stringify(visit))
    return visit.since
  } catch {
    return null
  }
}

export function useVisitSince(key: string): string | null {
  const [since] = useState(() =>
    typeof window === 'undefined' ? null : readVisitSince({ key, now: Date.now() }),
  )
  return since
}
