import type { PreviewItem } from '@dltech/atlas-plugin-services/client'
import type { ServiceRow } from '@dltech/atlas-plugin-services/core'
import { useMemo } from 'react'

import { createSessionLiveStore } from './session-live-store'
import { liveServicesOf, type TLiveService } from './services-model'
import { usePublishSessionLive, useSessionLive } from './use-session-live'

const liveServicesStore = createSessionLiveStore<Readonly<Record<string, TLiveService>>>()

export const usePublishLiveServices = (args: {
  sessionId: string
  rows: readonly ServiceRow[]
  asleep: boolean
  previews: readonly PreviewItem[]
}): void => {
  const { sessionId, rows, asleep, previews } = args
  const value = useMemo(() => liveServicesOf({ rows, asleep, previews }), [rows, asleep, previews])
  usePublishSessionLive({ store: liveServicesStore, sessionId, value })
}

export const useLiveService = (args: {
  sessionId: string
  serviceId: string
}): TLiveService | undefined => {
  const services = useSessionLive({ store: liveServicesStore, sessionId: args.sessionId })
  return services?.[args.serviceId]
}
