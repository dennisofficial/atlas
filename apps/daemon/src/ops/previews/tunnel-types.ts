import type { PreviewTunnelRedial } from '@dltech/atlas-protocol'

import type { Keeper } from '../../keeper/client'
import type { TunnelClockArgs } from './tunnel-clock'

export type TunnelState = 'stopped' | 'starting' | 'up' | 'failed'

export type TunnelStatus = {
  state: TunnelState
  pid?: number
  restarts: number
  upAt?: string
  lastError?: string
  tail: string
  recentRedial?: PreviewTunnelRedial
}

export type TunnelSupervisorArgs = TunnelClockArgs & {
  keeper: Keeper
  binary: string
  env: Record<string, string | undefined>
  file: string
  readyTimeoutMs: number
  heartbeatMs?: number | undefined
  onRedial?: ((result: PreviewTunnelRedial) => void) | undefined
  log(line: string): void
}
