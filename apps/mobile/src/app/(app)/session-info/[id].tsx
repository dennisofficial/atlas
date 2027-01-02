import { router, useLocalSearchParams } from 'expo-router'
import { useEffect } from 'react'

import { openSession } from '../../../navigation/open-session'
import { SessionInfoSheet } from '../../../sessions/session-info-sheet'
import { useSessionInfoEntry, useSessionInfoParent } from '../../../sessions/session-info-store'

export default function SessionInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const entry = useSessionInfoEntry(id)
  const parent = useSessionInfoParent(id)

  useEffect(() => {
    if (entry === undefined) router.back()
  }, [entry])

  if (entry === undefined) return null
  return <SessionInfoSheet entry={entry} parent={parent} onOpenSession={openSession} />
}
