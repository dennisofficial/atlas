import { type ContextToneThresholds, contextToneThresholdsOfSettings } from '@dltech/atlas-core'
import { useMemo } from 'react'

import { useSettings } from '../../settings/settings-provider'

export const useContextToneThresholds = (): ContextToneThresholds => {
  const { values } = useSettings()
  return useMemo(() => contextToneThresholdsOfSettings(values), [values])
}
