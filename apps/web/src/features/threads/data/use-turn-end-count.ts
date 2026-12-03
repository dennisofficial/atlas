'use client'

import { useEffect, useRef, useState } from 'react'

export function useTurnEndCount(working: boolean): number {
  const [count, setCount] = useState(0)
  const wasWorking = useRef(working)

  useEffect(() => {
    if (wasWorking.current && !working) setCount((current) => current + 1)
    wasWorking.current = working
  }, [working])

  return count
}
