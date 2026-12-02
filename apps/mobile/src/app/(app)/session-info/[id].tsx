import { router, useLocalSearchParams } from 'expo-router'
import { useEffect } from 'react'

import { SessionInfoSheet } from '../../../sessions/session-info-sheet'
import { useSessionInfoEntry } from '../../../sessions/session-info-store'

export default function SessionInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const entry = useSessionInfoEntry(id)

  useEffect(() => {
    if (entry === undefined) router.back()
  }, [entry])

  if (entry === undefined) return null
  return <SessionInfoSheet entry={entry} />
}
