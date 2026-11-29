import { useCallback, useEffect, useRef, useState } from 'react'

import { IDLE_STATUS, type IAutosaveStatus, runAutosave, SAVED_VISIBLE_MS } from './autosave-run'

export const useAutosave = (): {
  status: IAutosaveStatus
  run: (work: () => Promise<unknown>) => Promise<boolean>
} => {
  const [status, setStatus] = useState<IAutosaveStatus>(IDLE_STATUS)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const run = useCallback((work: () => Promise<unknown>) => {
    clearTimeout(timer.current)
    return runAutosave({
      work,
      setStatus,
      scheduleIdle: (callback) => {
        timer.current = setTimeout(callback, SAVED_VISIBLE_MS)
      },
    })
  }, [])

  return { status, run }
}

export const usePendingValue = <T>(
  value: T,
): { shown: T; hold: (to: T) => void; release: () => void } => {
  const [pending, setPending] = useState<{ from: T; to: T } | null>(null)
  const shown = pending !== null && pending.from === value ? pending.to : value
  return { shown, hold: (to) => setPending({ from: value, to }), release: () => setPending(null) }
}
