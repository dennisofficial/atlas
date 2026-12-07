'use client'

import { useMemo } from 'react'

import { contextToneThresholdsOfSettings, type ContextToneThresholds } from '@dltech/atlas-core'

import { useCloudSettings } from '@/lib/cloud-settings'

export function useContextToneThresholds(): ContextToneThresholds {
  const { data } = useCloudSettings().query
  return useMemo(() => contextToneThresholdsOfSettings(data ?? new Map()), [data])
}
