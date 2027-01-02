import { EServiceRunStatus, type DaemonEvent, type ServiceInfo } from '@dltech/atlas-protocol'

import type { KeptProcess } from '../../keeper/kept-process'
import { ECaptureKind } from '../../keeper/protocol'
import type { ManagedExit } from '../../process/managed'
import { keeperOf, type DaemonOpsDeps } from '../deps'
import { EProcessKind, keptOf, serviceProcessId, type ServiceMeta } from '../kept-meta'
import { oomRecorderOf } from '../oom/recorder'
import { LOG_DIR_LIMIT_BYTES, logPathOf } from './log-file'

export type ServiceStart = {
  key: string
  ready: boolean
  healthPath?: string | undefined
  readyDeadlineAt?: number | undefined
  readyTimeoutMs?: number | undefined
}

export type RunningService = {
  info: ServiceInfo
  start: ServiceStart
  child: KeptProcess
}

export type EndedService = {
  info: ServiceInfo
  start: ServiceStart
}

export const isRunning = (record: RunningService | EndedService): record is RunningService =>
  'child' in record

export type ServicesTable = {
  records: Map<string, RunningService | EndedService>
  deps: DaemonOpsDeps
  publish: (event: DaemonEvent) => void
  onExit(args: { info: ServiceInfo }): void
}

const metaOfService = (args: { info: ServiceInfo; start: ServiceStart }): ServiceMeta => ({
  kind: EProcessKind.Service,
  ...args.start,
  info: args.info,
})

export const saveService = (record: RunningService): void => {
  record.child.setMeta(metaOfService(record))
}

const settleExit = (args: {
  table: ServicesTable
  record: RunningService
  exit: ManagedExit
}): void => {
  const current = args.table.records.get(args.record.info.serviceId)
  if (current !== args.record) return
  const info = args.record.info
  const memory = args.exit.oom
    ? oomRecorderOf(args.table.deps).command({
        processes: args.exit.oomKills,
        command: info.command,
        publish: args.table.publish,
      })
    : null
  if (memory !== null) info.memory = memory
  if (args.exit.oom) {
    info.status = EServiceRunStatus.OomKilled
  } else if (
    info.status === EServiceRunStatus.Starting ||
    info.status === EServiceRunStatus.Ready
  ) {
    info.status = EServiceRunStatus.Exited
  }
  info.exitCode = args.exit.exitCode
  info.signal = args.exit.signal
  info.endedAt = Date.now()
  saveService(args.record)
  args.table.records.set(info.serviceId, { info, start: args.record.start })
  args.table.onExit({ info })
}

const watchExit = (args: { table: ServicesTable; record: RunningService }): void => {
  void args.record.child.exit().then((exit) => settleExit({ ...args, exit }))
}

export const spawnService = async (args: {
  table: ServicesTable
  start: ServiceStart
  op: {
    serviceId: string
    command: string
    cwd: string
    env?: Record<string, string> | undefined
    port?: number | undefined
  }
}): Promise<RunningService> => {
  const { op, start, table } = args
  const info: ServiceInfo = {
    serviceId: op.serviceId,
    command: op.command,
    pid: 1,
    port: op.port ?? null,
    status: EServiceRunStatus.Starting,
    exitCode: null,
    signal: null,
    startedAt: Date.now(),
  }
  const child = await keeperOf(table.deps).spawn({
    id: serviceProcessId(op.serviceId),
    cmd: ['/bin/sh', '-c', op.command],
    cwd: op.cwd,
    env: { ...table.deps.env, ...op.env },
    capture: {
      kind: ECaptureKind.File,
      path: logPathOf({ home: table.deps.home, serviceId: op.serviceId }),
      limitBytes: LOG_DIR_LIMIT_BYTES,
    },
    meta: metaOfService({ info, start }),
  })
  const record: RunningService = { info: { ...info, pid: child.pid }, start, child }
  table.records.set(op.serviceId, record)
  watchExit({ table, record })
  return record
}

export const restoreServices = (table: ServicesTable): readonly string[] => {
  const kept = keptOf({ keeper: keeperOf(table.deps), kind: EProcessKind.Service })
  return kept.map(({ process, meta }) => {
    const { info: stored, kind: _, ...start } = meta
    const info: ServiceInfo = { ...stored, pid: process.pid }
    if (info.endedAt !== undefined) {
      table.records.set(info.serviceId, { info, start })
      return info.serviceId
    }
    const record: RunningService = { info, start, child: process }
    table.records.set(info.serviceId, record)
    watchExit({ table, record })
    return info.serviceId
  })
}
