import { type ContextToneThresholds, contextToneThresholdsOfSettings } from '@dltech/atlas-core'
import React, { useMemo } from 'react'

import { ContextToneThresholdsProvider } from '../ui/context-tone-thresholds'
import { seedValuesOf } from './settings-values'

export const contextToneThresholdsOfPreferences = (
  preferences: Record<string, unknown>,
): ContextToneThresholds => contextToneThresholdsOfSettings(seedValuesOf({ preferences }))

const NO_PREFERENCES: Record<string, unknown> = {}

export function ContextToneProvider(props: {
  preferences: Record<string, unknown> | undefined
  children: React.ReactNode
}): React.ReactNode {
  const preferences = props.preferences ?? NO_PREFERENCES
  const thresholds = useMemo(() => contextToneThresholdsOfPreferences(preferences), [preferences])

  return (
    <ContextToneThresholdsProvider value={thresholds}>
      {props.children}
    </ContextToneThresholdsProvider>
  )
}
