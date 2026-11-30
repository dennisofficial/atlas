import { useCallback } from 'react'

import type { IAutosaveStatus } from '../autosave-run'
import { useSettings } from '../settings-provider'
import type { SettingsChanges } from '../settings-store'
import { useAutosave } from '../use-autosave'

export const useSettingSaver = (): {
  status: IAutosaveStatus
  save: (changes: SettingsChanges) => Promise<boolean>
} => {
  const settings = useSettings()
  const { status, run } = useAutosave()
  const save = useCallback(
    (changes: SettingsChanges) => run(() => settings.save(changes)),
    [run, settings],
  )
  return { status, save }
}
