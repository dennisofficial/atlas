import { type ContextToneThresholds, DEFAULT_CONTEXT_TONE_THRESHOLDS } from '@dltech/atlas-core'
import React from 'react'

const ContextToneThresholdsContext = React.createContext<ContextToneThresholds>(
  DEFAULT_CONTEXT_TONE_THRESHOLDS,
)

export const ContextToneThresholdsProvider = ContextToneThresholdsContext.Provider

export const useContextToneThresholds = (): ContextToneThresholds =>
  React.useContext(ContextToneThresholdsContext)
