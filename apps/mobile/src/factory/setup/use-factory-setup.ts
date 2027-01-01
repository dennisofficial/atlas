import {
  type FactorySetupDraft,
  factorySetupBlockerOf,
  factorySetupDraftOf,
  factoryTimezoneOf,
  factoryTurnOnInputOf,
  rebasedFactoryDraftOf,
} from '@dltech/atlas-client/factory'
import { routineSettingsFrom } from '@dltech/atlas-client/settings'
import type { FactoryView } from '@dltech/atlas-protocol'
import { useMemo, useState } from 'react'

import { alertBacklogFailure } from '../../backlog/backlog-alerts'
import { notifyBacklogChanged } from '../../backlog/backlog-changes'
import { notifyRoutinesChanged } from '../../routines/routine-changes'
import { useSettings } from '../../settings/settings-provider'
import { DEVICE_TIME_ZONE } from '../factory-device-zone'
import { useFactoryClient } from '../use-factory-client'

export type TFactorySetup = {
  draft: FactorySetupDraft
  timezone: string
  blocker: string | null
  saving: boolean
  edit: (draft: FactorySetupDraft) => void
  turnOn: () => Promise<boolean>
}

export const useFactorySetup = (view: FactoryView): TFactorySetup => {
  const client = useFactoryClient()
  const settings = useSettings()
  const [edited, setEdited] = useState<FactorySetupDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const fresh = useMemo(() => factorySetupDraftOf(view), [view])
  const draft = useMemo(() => rebasedFactoryDraftOf({ fresh, edited }), [fresh, edited])
  const timezone = factoryTimezoneOf({
    view,
    preferred: routineSettingsFrom(settings.values).timezone,
    device: DEVICE_TIME_ZONE,
  })
  const { projectId } = view
  const blocker = factorySetupBlockerOf({ draft, turningOn: view.factory?.enabled !== true })

  const turnOn = async (): Promise<boolean> => {
    if (client === null || blocker !== null) return false
    setSaving(true)
    try {
      await client.turnOn(factoryTurnOnInputOf({ draft, projectId, timezone }))
      setEdited(null)
      notifyRoutinesChanged()
      notifyBacklogChanged(projectId)
      return true
    } catch (error) {
      alertBacklogFailure({ title: 'Could not save the factory', error })
      return false
    } finally {
      setSaving(false)
    }
  }

  return { draft, timezone, blocker, saving, edit: setEdited, turnOn }
}
