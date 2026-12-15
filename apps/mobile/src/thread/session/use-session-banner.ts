import { useHeaderHeight } from 'expo-router/build/react-navigation/elements/index'
import { useCallback, useState } from 'react'

import { usesGlassHeader } from '../../navigation/glass-header'
import type { SessionHeader } from './session-header'
import { ESummaryState } from './use-resolved-session-summary'

export type SessionBanner = {
  state: ESummaryState
  known: boolean
  knownActive: boolean
  showArchivedBanner: boolean
  top: number
  onRestored: () => void
  onRetrySummary: () => void
}

export function useSessionBanner(args: {
  sessionId: string
  header: SessionHeader
  summaryState: ESummaryState
  onRetrySummary: () => void
}): SessionBanner {
  const { sessionId, header, summaryState, onRetrySummary } = args
  const [restoredId, setRestoredId] = useState<string | null>(null)
  const handleRestored = useCallback(() => setRestoredId(sessionId), [sessionId])
  const headerHeight = useHeaderHeight()
  const known = summaryState === ESummaryState.Known
  const restored = restoredId === sessionId
  return {
    state: summaryState,
    known,
    knownActive: known && (!header.archived || restored),
    showArchivedBanner: known && (header.archived || restored),
    top: usesGlassHeader() ? headerHeight : 0,
    onRestored: handleRestored,
    onRetrySummary,
  }
}
