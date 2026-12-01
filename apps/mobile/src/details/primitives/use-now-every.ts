import { useEffect, useState } from 'react'

export const useNowEvery = (args: { enabled: boolean; tickMs: number }): number => {
  const { enabled, tickMs } = args
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), tickMs)
    return () => clearInterval(timer)
  }, [enabled, tickMs])

  return now
}
