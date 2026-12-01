import { EPodPowerPhase, EServiceStatus } from '@dltech/atlas-core'
import type { ServiceRow } from '@dltech/atlas-plugin-services/core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

export const serviceNameOf = (row: ServiceRow): string =>
  row.name?.trim() || row.command.trim().split(/\s+/)[0] || row.serviceId

export const podAsleepOf = (status: SessionStatusOutput | undefined): boolean =>
  status?.pod?.power?.phase === EPodPowerPhase.Asleep

export const servicePausedOf = (args: { row: ServiceRow; asleep: boolean }): boolean =>
  args.asleep && args.row.status === EServiceStatus.Running
