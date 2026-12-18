'use client'

import { useCallback, useState } from 'react'

export const useToggledSet = (): readonly [ReadonlySet<string>, (id: string) => void] => {
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set())
  const toggle = useCallback((id: string) => {
    setHeld((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  return [held, toggle]
}
