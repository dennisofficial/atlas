import { router, useLocalSearchParams, usePathname } from 'expo-router'
import { useEffect } from 'react'

import { applyNavigation } from '../../../navigation/apply-navigation'
import { sessionOpenOf } from '../../../navigation/root-navigation'
import { SessionInfoSheet } from '../../../sessions/session-info-sheet'
import { useSessionInfoEntry, useSessionInfoParent } from '../../../sessions/session-info-store'

export default function SessionInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const pathname = usePathname()
  const entry = useSessionInfoEntry(id)
  const parent = useSessionInfoParent(id)

  useEffect(() => {
    if (entry === undefined) router.back()
  }, [entry])

  const handleOpenSession = (sessionId: string) =>
    applyNavigation(sessionOpenOf({ pathname, id: sessionId }))

  if (entry === undefined) return null
  return <SessionInfoSheet entry={entry} parent={parent} onOpenSession={handleOpenSession} />
}
