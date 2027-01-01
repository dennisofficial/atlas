import {
  factoryConflictsOf,
  type FactorySetupConflicts,
  type FactorySetupDraft,
  factorySetupBlockerOf,
  factorySetupDraftOf,
  type FactorySetupHeld,
  factoryTimezoneOf,
  factoryTurnOnInputOf,
  heldFactoryEditOf,
  NO_FACTORY_CONFLICTS,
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
  turningOn: boolean
  conflicts: FactorySetupConflicts
  saving: boolean
  edit: (draft: FactorySetupDraft) => void
  turnOn: () => Promise<boolean>
}

export const useFactorySetup = (view: FactoryView): TFactorySetup => {
  const client = useFactoryClient()
  const settings = useSettings()
  const [held, setHeld] = useState<FactorySetupHeld | null>(null)
  const [saving, setSaving] = useState(false)
  const fresh = useMemo(() => factorySetupDraftOf(view), [view])
  const draft = useMemo(() => rebasedFactoryDraftOf({ fresh, held }), [fresh, held])
  const edit = (next: FactorySetupDraft) =>
    setHeld((current) => heldFactoryEditOf({ fresh, held: current, next }))
  const timezone = factoryTimezoneOf({
    view,
    preferred: routineSettingsFrom(settings.values).timezone,
    device: DEVICE_TIME_ZONE,
  })
  const { projectId } = view
  const turningOn = view.factory?.enabled !== true
  const blocker = factorySetupBlockerOf({ draft, turningOn })
  const conflicts = saving ? NO_FACTORY_CONFLICTS : factoryConflictsOf({ fresh, held })

  const turnOn = async (): Promise<boolean> => {
    if (client === null || blocker !== null) return false
    setSaving(true)
    try {
      await client.turnOn(factoryTurnOnInputOf({ draft, projectId, timezone }))
      setHeld(null)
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

  return { draft, timezone, blocker, turningOn, conflicts, saving, edit, turnOn }
}
