import { EPodPowerPhase, ESessionStatus, SANDBOX_WAKE_REASON } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'
import { ESessionConnection } from '@dltech/atlas-client/stream'

export type ConnectionView = {
  cloudConnected: boolean
  reconnecting: boolean
  disconnected: boolean
  waking: boolean
  waitingForSandbox: boolean
  stale: boolean
  sandboxSince: string | null
}

const NOT_UP: ReadonlySet<EPodPowerPhase> = new Set([
  EPodPowerPhase.Starting,
  EPodPowerPhase.Asleep,
  EPodPowerPhase.Failed,
])

export const connectionViewOf = (args: {
  connection: ESessionConnection
  status: SessionStatusOutput | undefined
}): ConnectionView => {
  const phase = args.status?.pod?.power?.phase
  const startWait =
    args.status?.state === ESessionStatus.WaitingForSandbox &&
    args.status.reason !== SANDBOX_WAKE_REASON

  return {
    cloudConnected:
      args.connection === ESessionConnection.Live ||
      args.connection === ESessionConnection.CatchingUp,
    reconnecting: args.connection === ESessionConnection.Reconnecting,
    disconnected: args.connection === ESessionConnection.Offline,
    waking: phase !== undefined && NOT_UP.has(phase),
    waitingForSandbox: startWait,
    stale: args.connection === ESessionConnection.CatchingUp,
    sandboxSince: startWait ? (args.status?.since ?? null) : null,
  }
}
