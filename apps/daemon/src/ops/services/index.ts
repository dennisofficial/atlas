import { messageOf } from '@dltech/atlas-core'
import {
  CallFailureError,
  ECallFailure,
  EServiceRunStatus,
  type DaemonEvent,
  type ServiceInfo,
  type ServicesStartOp,
} from '@dltech/atlas-protocol'
import {
  type DaemonGroupFactory,
  type GroupContext,
  defineOp,
  EffectsUnknownError,
} from '@dltech/atlas-protocol/engine'

import type { DaemonOpsDeps } from '../deps'
import { readLog } from './log-file'
import { awaitStarted } from './ready'
import { reapService } from './reap'
import {
  type EndedService,
  type RunningService,
  isRunning,
  restoreServices,
  saveService,
  spawnService,
} from './records'

const READY_TIMEOUT_DEFAULT_MS = 60_000
const PORT_ENV = 'PORT'

export const servicesGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  (groupCtx: GroupContext) => {
    const records = new Map<string, RunningService | EndedService>()
    const starting = new Set<string>()
    const table = {
      records,
      deps,
      publish: (event: DaemonEvent): void => groupCtx.publish(event),
      onExit: ({ info }: { info: ServiceInfo }): void =>
        groupCtx.publish({ type: 'services.ended', serviceId: info.serviceId, info }),
    }
    let unannounced = restoreServices(table)

    const announceEnded = (): void => {
      for (const serviceId of unannounced) {
        const record = records.get(serviceId)
        if (record !== undefined && !isRunning(record)) table.onExit({ info: record.info })
      }
      unannounced = []
    }

    const runningRecord = (serviceId: string): RunningService => {
      const record = records.get(serviceId)
      if (record === undefined) {
        throw new CallFailureError({
          code: ECallFailure.NotFound,
          message: `no such service: ${serviceId}`,
        })
      }
      if (!isRunning(record)) {
        throw new CallFailureError({
          code: ECallFailure.InvalidInput,
          message: `service is not running: ${serviceId}`,
        })
      }
      return record
    }

    const startedInfo = async (serviceId: string): Promise<ServiceInfo> => {
      await awaitStarted({ table, serviceId })
      const record = records.get(serviceId)
      if (record === undefined) {
        throw new CallFailureError({
          code: ECallFailure.NotFound,
          message: `no such service: ${serviceId}`,
        })
      }
      return { ...record.info }
    }

    const launch = async (args: { op: ServicesStartOp; key: string }): Promise<void> => {
      const { op, key } = args
      const existing = records.get(op.serviceId)
      if (starting.has(op.serviceId) || (existing !== undefined && isRunning(existing))) {
        throw new CallFailureError({
          code: ECallFailure.AlreadyExists,
          message: `service already running: ${op.serviceId}`,
        })
      }
      const env =
        op.port === undefined
          ? op.env
          : { ...op.env, [PORT_ENV]: op.env?.[PORT_ENV] ?? String(op.port) }
      const readyTimeoutMs = op.readyTimeoutMs ?? READY_TIMEOUT_DEFAULT_MS
      starting.add(op.serviceId)
      try {
        await spawnService({
          table,
          op: { serviceId: op.serviceId, command: op.command, cwd: op.cwd, env, port: op.port },
          start: {
            key,
            ready: false,
            readyTimeoutMs,
            readyDeadlineAt: Date.now() + readyTimeoutMs,
            ...(op.healthPath === undefined ? {} : { healthPath: op.healthPath }),
          },
        })
      } catch (error) {
        if (error instanceof CallFailureError || error instanceof EffectsUnknownError) throw error
        throw new CallFailureError({ code: ECallFailure.SpawnFailed, message: messageOf(error) })
      } finally {
        starting.delete(op.serviceId)
      }
    }

    const stop = async (serviceId: string): Promise<ServiceInfo> => {
      const record = runningRecord(serviceId)
      record.info.status = EServiceRunStatus.Stopped
      saveService(record)
      record.child.kill()
      await record.child.exit()
      const settled = records.get(serviceId)
      return { ...(settled?.info ?? record.info) }
    }

    const list = (): ServiceInfo[] => [...records.values()].map((record) => ({ ...record.info }))

    const ownedByLiveRecord = (pid: number): boolean =>
      [...records.values()].some((record) => isRunning(record) && record.info.pid === pid)

    const reap = async (args: { pid: number; command: string }) => ({
      outcome: await reapService({ ...args, owned: ownedByLiveRecord(args.pid) }),
    })

    return {
      name: 'services',
      ops: [
        defineOp({
          op: 'services.start',
          run: async ({ op, ctx }) => {
            await launch({ op, key: ctx.key })
            return await startedInfo(op.serviceId)
          },
          resume: async ({ op, ctx }) => {
            if (records.get(op.serviceId)?.start.key !== ctx.key) return null
            return await startedInfo(op.serviceId)
          },
        }),
        defineOp({ op: 'services.stop', run: ({ op }) => stop(op.serviceId) }),
        defineOp({ op: 'services.list', run: () => Promise.resolve(list()) }),
        defineOp({ op: 'services.reap', run: ({ op }) => reap(op) }),
        defineOp({
          op: 'services.log',
          run: ({ op }) => {
            if (!records.has(op.serviceId)) {
              throw new CallFailureError({
                code: ECallFailure.NotFound,
                message: `no such service: ${op.serviceId}`,
              })
            }
            return Promise.resolve(
              readLog({
                home: deps.home,
                serviceId: op.serviceId,
                offset: op.offset,
                limit: op.limit,
              }),
            )
          },
        }),
      ],
      onConnect: announceEnded,
      detach: async () => undefined,
      stop: async () => {
        const running = [...records.values()].filter(isRunning)
        for (const record of running) record.child.kill()
        await Promise.all(running.map((record) => record.child.exit()))
      },
    }
  }
