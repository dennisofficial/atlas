'use client'

import { useState } from 'react'

export function usePendingValue<T>(value: T): {
  shown: T
  hold: (to: T) => void
  release: () => void
} {
  const [pending, setPending] = useState<{ from: T; to: T } | null>(null)
  const shown = pending !== null && pending.from === value ? pending.to : value
  return { shown, hold: (to) => setPending({ from: value, to }), release: () => setPending(null) }
}
