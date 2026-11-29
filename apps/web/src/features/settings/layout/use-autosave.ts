'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { errorMessageOf } from '../data/personal/error-message'

export enum ESaveState {
  Idle = 'idle',
  Saving = 'saving',
  Saved = 'saved',
  Failed = 'failed',
}

export type AutosaveStatus = { state: ESaveState; message: string | null }

export type AutosaveRun = (work: () => Promise<unknown>) => Promise<boolean>

const SAVED_VISIBLE_MS = 2000
const IDLE: AutosaveStatus = { state: ESaveState.Idle, message: null }

export function useAutosave(): {
  status: AutosaveStatus
  run: AutosaveRun
} {
  const [status, setStatus] = useState<AutosaveStatus>(IDLE)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
  }, [])
  useEffect(() => clearTimer, [clearTimer])

  const run = useCallback(
    async (work: () => Promise<unknown>) => {
      clearTimer()
      setStatus({ state: ESaveState.Saving, message: null })
      try {
        await work()
      } catch (error) {
        setStatus({ state: ESaveState.Failed, message: errorMessageOf(error) })
        return false
      }
      setStatus({ state: ESaveState.Saved, message: null })
      timer.current = setTimeout(() => setStatus(IDLE), SAVED_VISIBLE_MS)
      return true
    },
    [clearTimer],
  )
  return { status, run }
}
