import { messageOf } from '@dltech/atlas-core'
import { CallFailureError, ECallFailure, EServiceRunStatus } from '@dltech/atlas-protocol'

import { waitForHealth, waitForPort } from './port-probe'
import { type RunningService, type ServicesTable, isRunning, saveService } from './records'

const SHORT_EXIT_GRACE_MS = 200

const sleepMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const failed = (message: string): CallFailureError =>
  new CallFailureError({ code: ECallFailure.Internal, message })

const killAndWait = async (record: RunningService): Promise<void> => {
  record.child.kill()
  await record.child.exit().catch((error: unknown) => {
    console.error(`atlas-daemon lost the exit of a service: ${messageOf(error)}`)
  })
}

export const awaitStarted = async (args: {
  table: ServicesTable
  serviceId: string
}): Promise<void> => {
  const { table, serviceId } = args
  const record = table.records.get(serviceId)
  if (record === undefined || record.start.ready) return
  const { port, status } = record.info
  if (port === null) {
    if (!isRunning(record)) return
    await Promise.race([record.child.exit(), sleepMs(SHORT_EXIT_GRACE_MS)])
    return
  }
  if (!isRunning(record) || status !== EServiceRunStatus.Starting) {
    throw failed(`service ${serviceId} exited before port ${port} became ready`)
  }
  const { readyTimeoutMs = 0, readyDeadlineAt = 0, healthPath } = record.start
  const remaining = (): number => Math.max(1, readyDeadlineAt - Date.now())
  const stillRunning = (): boolean => table.records.get(serviceId) === record
  const cancelled = (): boolean => !stillRunning()

  if (!(await waitForPort({ port, timeoutMs: remaining(), cancelled }))) {
    if (!stillRunning()) {
      throw failed(`service ${serviceId} exited before port ${port} became ready`)
    }
    await killAndWait(record)
    throw failed(`service ${serviceId} not ready within ${readyTimeoutMs} ms`)
  }
  if (healthPath !== undefined) {
    const healthy = await waitForHealth({
      port,
      path: healthPath,
      timeoutMs: remaining(),
      cancelled,
    })
    if (!healthy) {
      await killAndWait(record)
      throw failed(
        `service ${serviceId} did not answer GET ${healthPath} within ${readyTimeoutMs} ms`,
      )
    }
  }
  record.info.status = EServiceRunStatus.Ready
  record.start.ready = true
  saveService(record)
  table.publish({ type: 'services.ready', serviceId })
}
