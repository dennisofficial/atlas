import type { ControlPlane } from '@dltech/atlas-control'
import { sandboxStatusIsAsleep } from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { recordSandboxRunCloseForInstance, recordSandboxRunReopenForInstance } from './sandbox-runs'

export const applySandboxStatus = async (args: {
  plane: Pick<ControlPlane, 'setSandboxStatus'>
  sandboxInstanceId: string
  status: ESandboxStatus
  reason?: string | undefined
  at: string
}): Promise<boolean> => {
  const { plane, sandboxInstanceId, status, reason, at } = args
  const applied = await plane.setSandboxStatus({ sandboxInstanceId, status, reason, at })
  if (!applied) return false
  const run = { sandboxInstanceId, at: Date.parse(at) }
  if (sandboxStatusIsAsleep(status)) await recordSandboxRunCloseForInstance(run)
  if (status === ESandboxStatus.Running) await recordSandboxRunReopenForInstance(run)
  return true
}
