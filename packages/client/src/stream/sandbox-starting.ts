import { ESandboxStatus } from '@dltech/atlas-protocol'

const STARTING: ReadonlySet<ESandboxStatus> = new Set([
  ESandboxStatus.Provisioning,
  ESandboxStatus.Starting,
  ESandboxStatus.Restarting,
  ESandboxStatus.Updating,
  ESandboxStatus.Waking,
])

export const isSandboxStartingOf = (status: ESandboxStatus | undefined): boolean =>
  status !== undefined && STARTING.has(status)
