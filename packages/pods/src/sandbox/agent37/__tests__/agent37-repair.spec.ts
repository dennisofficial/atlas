import { describe, expect, it, setSystemTime } from 'bun:test'

import { EWakeFailure, WakeFailedError } from '../../wake-failure'
import type { Agent37Client } from '../agent37-client'
import {
  AGENT37_REPAIR_HEALTH_BUDGET_MS,
  agent37RepairHealthFailureOf,
  repairAgent37IfWedged,
} from '../agent37-lifecycle'
import type { Agent37StatusReason } from '../agent37-types'
import { HEALTHY, clientOf, logsOf, statusesOf } from './agent37-lifecycle.fixtures'

describe('repairAgent37IfWedged', () => {
  it('leaves a healthy container alone', async () => {
    const { get } = statusesOf(['running'])
    const { client, updates } = clientOf({ get })

    expect(await repairAgent37IfWedged({ client, id: 'inst-1' })).toBe(false)
    expect(updates).toEqual([])
  })

  it('logs why it resets the os layer and waits for the container to run again', async () => {
    const { get } = statusesOf(['running'])
    let reads = 0
    const lines: string[] = []
    const { client, updates } = clientOf({
      get,
      logs: () => {
        reads += 1
        return logsOf(reads === 1 ? { ...HEALTHY, running: false, restart_count: 62 } : HEALTHY)
      },
    })

    const repaired = await repairAgent37IfWedged({
      client,
      id: 'inst-1',
      pollMs: 1,
      log: (line) => lines.push(line),
    })

    expect(repaired).toBe(true)
    expect(updates).toEqual(['inst-1'])
    expect(lines).toContain(
      'agent37 instance inst-1 crash-loops (restart_count 62); resetting its os layer',
    )
  })

  it('waits for an os reset that keeps the instance updating far past 10 minutes', async () => {
    const startAt = Date.now()
    let reads = 0
    const get: Agent37Client['get'] = async ({ id }) => {
      reads += 1
      setSystemTime(new Date(startAt + reads * 10 * 60_000))
      return { id, status: reads <= 4 ? 'updating' : 'running', url: '' }
    }
    let logReads = 0
    const { client } = clientOf({
      get,
      logs: () => {
        logReads += 1
        return logsOf(logReads === 1 ? { ...HEALTHY, running: false, restart_count: 5 } : HEALTHY)
      },
    })

    try {
      expect(await repairAgent37IfWedged({ client, id: 'inst-1', pollMs: 1 })).toBe(true)
      expect(reads).toBe(5)
    } finally {
      setSystemTime()
    }
  })

  it('fails as a provider failure when the reset leaves the instance asleep with a fresh reason', async () => {
    const reason: Agent37StatusReason = {
      code: 'timeout',
      operation: 'update',
      message: 'The operation timed out',
      at: Math.ceil(Date.now() / 1000) + 60,
    }
    const get: Agent37Client['get'] = async ({ id }) => ({
      id,
      status: 'sleeping',
      url: '',
      status_reason: reason,
    })
    const { client } = clientOf({
      get,
      logs: () => logsOf({ ...HEALTHY, running: false, restart_count: 5 }),
    })

    const failure = await repairAgent37IfWedged({ client, id: 'inst-1', pollMs: 1 }).catch(
      (error: unknown) => error,
    )

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect((failure as WakeFailedError).report.reason).toBe(EWakeFailure.Provider)
  })

  it('fails as an Atlas deadline when Agent37 reports running but health stays down', async () => {
    const { get } = statusesOf(['running'])
    const { client } = clientOf({
      get,
      logs: () => logsOf({ ...HEALTHY, running: false, restart_count: 5 }),
    })

    const failure = await repairAgent37IfWedged({
      client,
      id: 'inst-1',
      pollMs: 1,
      healthBudgetMs: 5,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(WakeFailedError)
    const report = (failure as WakeFailedError).report
    expect(report.reason).toBe(EWakeFailure.Deadline)
    expect(report.sandboxReason).toBeUndefined()
    expect(report.error).toBe(
      'Agent37 reports the pod running, but its health check did not pass within 0 min after Atlas reset it',
    )
  })

  it('names 10 minutes as the health budget after a reset', () => {
    expect(AGENT37_REPAIR_HEALTH_BUDGET_MS).toBe(10 * 60_000)
    expect(
      agent37RepairHealthFailureOf({
        instanceId: 'inst-1',
        budgetMs: AGENT37_REPAIR_HEALTH_BUDGET_MS,
      }).report.error,
    ).toBe(
      'Agent37 reports the pod running, but its health check did not pass within 10 min after Atlas reset it',
    )
  })
})
