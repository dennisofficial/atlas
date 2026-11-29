'use client'

import { useState } from 'react'

import { type SettingChanges, type SettingValues } from '@/lib/cloud-settings'

import { useAutosave, type AutosaveRun, type AutosaveStatus } from '../../layout/use-autosave'

const sameValue = <T>(left: T, right: T): boolean => JSON.stringify(left) === JSON.stringify(right)

type PendingArgs<TValue> = {
  values: SettingValues
  fromValues: (values: SettingValues) => TValue
  toChanges: (args: { saved: TValue; draft: TValue }) => SettingChanges
  save: (changes: SettingChanges) => Promise<void>
}

export function usePendingSettings<TValue>(args: PendingArgs<TValue> & { run: AutosaveRun }): {
  value: TValue
  setValue: (next: TValue) => void
} {
  const saved = args.fromValues(args.values)
  const [pending, setPending] = useState<{ from: TValue; to: TValue } | null>(null)
  const value = pending !== null && sameValue(pending.from, saved) ? pending.to : saved
  const { save, toChanges, run } = args

  const setValue = (next: TValue) => {
    setPending({ from: saved, to: next })
    void run(() => save(toChanges({ saved, draft: next }))).then((ok) => {
      if (!ok) setPending(null)
    })
  }
  return { value, setValue }
}

export function useAutosaveSettings<TValue>(args: PendingArgs<TValue>): {
  value: TValue
  setValue: (next: TValue) => void
  status: AutosaveStatus
} {
  const { status, run } = useAutosave()
  const { value, setValue } = usePendingSettings({ ...args, run })
  return { value, setValue, status }
}
