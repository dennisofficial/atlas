'use client'

import { useMemo } from 'react'

import { openSandboxWakeOf } from '@dltech/atlas-core'
import { podStartFactsOf, podStartHintOf } from '@dltech/atlas-client/transcript'

import { useNow } from '@/features/threads/data/use-now'

import { useSessionPaneValue } from './pane-value'

export function usePodWakingLine(): string | undefined {
  const { status, events } = useSessionPaneValue()
  const openWake = useMemo(() => openSandboxWakeOf(events), [events])
  const now = useNow(openWake !== undefined)
  return podStartHintOf({ pod: podStartFactsOf(status), openWake, now })
}
