import { detailsOf } from '@dltech/atlas-api-router'
import { EServiceStatus } from '@dltech/atlas-core'
import type { ServiceRow } from '@dltech/atlas-plugin-services/core'
import type { PreviewItem } from '@dltech/atlas-plugin-services/client'
import { EPodNotReady } from '@dltech/atlas-protocol'
import { serviceNameOf, servicePausedOf } from '@dltech/atlas-session-details'

export enum EServiceDot {
  Running = 'running',
  Paused = 'paused',
  Exited = 'exited',
  Killed = 'killed',
}

export type ServiceRowView = {
  serviceId: string
  name: string
  port: string | undefined
  dot: EServiceDot
  paused: boolean
  canAct: boolean
  preview: PreviewItem | undefined
}

const dotOf = (args: { status: EServiceStatus; paused: boolean }): EServiceDot => {
  if (args.paused) return EServiceDot.Paused
  if (args.status === EServiceStatus.Running) return EServiceDot.Running
  if (args.status === EServiceStatus.Killed) return EServiceDot.Killed
  return EServiceDot.Exited
}

export const serviceRowViewOf = (args: {
  row: ServiceRow
  asleep: boolean
  previews: readonly PreviewItem[]
}): ServiceRowView => {
  const { row } = args
  const name = serviceNameOf(row)
  const paused = servicePausedOf({ row, asleep: args.asleep })
  const port = row.port === undefined || name === `:${row.port}` ? undefined : `:${row.port}`
  return {
    serviceId: row.serviceId,
    name,
    port,
    dot: dotOf({ status: row.status, paused }),
    paused,
    canAct: row.status === EServiceStatus.Running && !paused,
    preview: args.previews.find((preview) => preview.serviceId === row.serviceId),
  }
}

export type TLiveService = { view: ServiceRowView; command: string }

export const liveServicesOf = (args: {
  rows: readonly ServiceRow[]
  asleep: boolean
  previews: readonly PreviewItem[]
}): Record<string, TLiveService> =>
  Object.fromEntries(
    args.rows.map((row) => [
      row.serviceId,
      {
        view: serviceRowViewOf({ row, asleep: args.asleep, previews: args.previews }),
        command: row.command,
      },
    ]),
  )

export const serviceLogFailureTextOf = (failure: unknown): string =>
  detailsOf(failure)?.code === EPodNotReady.NotReady
    ? 'The pod is asleep. Wake it to read the log.'
    : 'The log is unavailable.'

export const serviceLogTextOf = (text: string): string => (text === '' ? 'No output yet' : text)
