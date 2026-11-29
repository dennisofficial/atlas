'use client'

import { useState } from 'react'

import { type SettingChanges, type SettingValues } from '@/lib/cloud-settings'

import { useAutosave, type AutosaveStatus } from '../../layout/use-autosave'

const sameValue = <T>(left: T, right: T): boolean => JSON.stringify(left) === JSON.stringify(right)

export function useAutosaveSettings<TValue>(args: {
  values: SettingValues
  fromValues: (values: SettingValues) => TValue
  toChanges: (args: { saved: TValue; draft: TValue }) => SettingChanges
  save: (changes: SettingChanges) => Promise<void>
}): { value: TValue; setValue: (next: TValue) => void; status: AutosaveStatus } {
  const saved = args.fromValues(args.values)
  const { status, run } = useAutosave()
  const [pending, setPending] = useState<{ from: TValue; to: TValue } | null>(null)
  const value = pending !== null && sameValue(pending.from, saved) ? pending.to : saved
  const { save, toChanges } = args

  const setValue = (next: TValue) => {
    setPending({ from: saved, to: next })
    void run(() => save(toChanges({ saved, draft: next }))).then((ok) => {
      if (!ok) setPending(null)
    })
  }
  return { value, setValue, status }
}
