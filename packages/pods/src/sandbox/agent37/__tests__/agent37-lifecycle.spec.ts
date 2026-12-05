import { describe, expect, it, setSystemTime } from 'bun:test'

import { EPodStart } from '../../sandbox-provider'
import { EWakeFailure, WakeFailedError } from '../../wake-failure'
import { Agent37Error, type Agent37Client } from '../agent37-client'
import {
  AGENT37_REPAIR_HEALTH_BUDGET_MS,
  AGENT37_WEDGED_RESTARTS,
  agent37RepairHealthFailureOf,
  agent37SleptForMsOf,
  agent37StartOf,
  agent37WedgedOf,
  repairAgent37IfWedged,
  settleAgent37Instance,
  sleepAgent37Instance,
} from '../agent37-lifecycle'
import { readyAgent37Instance, type Agent37RunningReport } from '../agent37-ready'
import type {
  Agent37Health,
  Agent37Logs,
  Agent37Status,
  Agent37StatusReason,
} from '../agent37-types'

const HEALTHY: Agent37Health = {
  running: true,
  restart_count: 0,
  exit_code: null,
  oom_suspected: false,
}

const logsOf = (health: Agent37Health | null): Agent37Logs => ({
  logs: '',
  truncated: false,
  health,
  fetched_at: 0,
})

const statusesOf = (statuses: readonly Agent37Status[]) => {
  let reads = 0
  const get: Agent37Client['get'] = async ({ id }) => {
    const status = statuses[Math.min(reads, statuses.length - 1)] ?? 'running'
    reads += 1
    return { id, status, url: `https://${id}.agent37.app` }
  }
  return { get, reads: () => reads }
}

const clientOf = (args: { get: Agent37Client['get']; logs?: (() => Agent37Logs) | undefined }) => {
  const updates: string[] = []
  const slept: string[] = []
  const started: string[] = []
  const client: Agent37Client = {
    create: async () => {
      throw new Error('unused')
    },
    get: args.get,
    list: async () => ({ data: [] }),
    remove: async () => undefined,
    sleep: async ({ id }) => void slept.push(id),
    start: async ({ id }) => {
      started.push(id)
      return { id, status: 'running' }
    },
    resize: async ({ id }) => ({ id, status: 'running', url: '' }),
    update: async ({ id }) => {
      updates.push(id)
      return { id, status: 'updating' }
    },
    edit: async ({ id, metadata }) => ({
      id,
      status: 'running',
      url: `https://${id}.agent37.app`,
      metadata,
    }),
    logs: async () => (args.logs === undefined ? logsOf(HEALTHY) : args.logs()),
    exec: async () => ({ exit_code: 0, stdout: '', stderr: '', truncated: false }),
    probe: async () => ({ status: 200, body: '' }),
    signedUrl: async ({ id, port }) => `https://${id}-${port}.agent37.app/?a37_token=a37`,
    usage: async () => ({ from: '', to: '' }),
    metrics: async () => ({
      series: {},
      limits: { cpu_cores: 0, memory_bytes: 0, disk_bytes: 0 },
      hours: 1,
      step_seconds: 60,
      fetched_at: 0,
    }),
    events: async () => ({ from: '', to: '', events: [] }),
  }
  return { client, updates, slept, started }
}

describe('agent37WedgedOf', () => {
  it('is true only for a stopped container that has crash-looped past the threshold', () => {
    expect(agent37WedgedOf(null)).toBe(false)
    expect(agent37WedgedOf(HEALTHY)).toBe(false)
    expect(agent37WedgedOf({ ...HEALTHY, running: false, restart_count: 2 })).toBe(false)
    expect(
      agent37WedgedOf({ ...HEALTHY, running: false, restart_count: AGENT37_WEDGED_RESTARTS }),
    ).toBe(true)
  })
})

describe('settleAgent37Instance', () => {
  it('waits through a resize that leaves the instance updating', async () => {
    const { get, reads } = statusesOf(['updating', 'updating', 'running'])
    const { client } = clientOf({ get })

    const instance = await settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

    expect(instance.status).toBe('running')
    expect(reads()).toBe(3)
  })

  it('keeps waiting on a transient status past any budget of its own until Agent37 settles it', async () => {
    const startAt = Date.now()
    let reads = 0
    const get: Agent37Client['get'] = async ({ id }) => {
      reads += 1
      setSystemTime(new Date(startAt + reads * 10 * 60_000))
      return { id, status: reads <= 4 ? 'updating' : 'running', url: '' }
    }
    const { client } = clientOf({ get })

    try {
      const instance = await settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

      expect(instance.status).toBe('running')
      expect(reads).toBe(5)
    } finally {
      setSystemTime()
    }
  })

  it('fails with the status it stayed in when the caller gives it a budget', async () => {
    const { get } = statusesOf(['updating'])
    const { client } = clientOf({ get })

    await expect(
      settleAgent37Instance({ client, id: 'inst-1', budgetMs: 5, pollMs: 1 }),
    ).rejects.toThrow('stayed updating for 0s instead of settling')
  })

  it('reads again after a read that times out or cannot reach Agent37', async () => {
    const failures: unknown[] = [
      new DOMException('The operation timed out', 'TimeoutError'),
      Object.assign(new TypeError('ECONNREFUSED: Unable to connect'), { code: 'ECONNREFUSED' }),
      new Agent37Error({ status: 503, code: 'unknown', retryable: true }),
    ]
    const lines: string[] = []
    const get: Agent37Client['get'] = async ({ id }) => {
      const failure = failures.shift()
      if (failure !== undefined) throw failure
      return { id, status: 'running', url: '' }
    }
    const { client } = clientOf({ get })

    const instance = await settleAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      log: (line) => lines.push(line),
    })

    expect(instance.status).toBe('running')
    expect(lines.filter((line) => line.includes('reading it again'))).toHaveLength(3)
  })

  it('fails on a refusal that another read cannot change', async () => {
    const get: Agent37Client['get'] = async () => {
      throw new Agent37Error({ status: 401, code: 'unauthorized', retryable: false })
    }
    const { client } = clientOf({ get })

    await expect(settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).rejects.toThrow(
      '401 unauthorized',
    )
  })

  it.each([
    ['a TypeError not from fetch', new TypeError('instance.status is not a function')],
    ['a parse error', new SyntaxError('Unexpected token <')],
    [
      'a coded error that is not a network failure',
      Object.assign(new Error('bad'), { code: 'ERR_INVALID_ARG_VALUE' }),
    ],
    ['an abort', new DOMException('aborted', 'AbortError')],
  ])('fails on %s instead of reading again', async (_name, thrown) => {
    let reads = 0
    const get: Agent37Client['get'] = async () => {
      reads += 1
      throw thrown
    }
    const { client } = clientOf({ get })

    await expect(settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).rejects.toBe(thrown)
    expect(reads).toBe(1)
  })
})

describe('sleepAgent37Instance', () => {
  it('settles a resized instance before it sleeps it, once', async () => {
    const { get } = statusesOf(['updating', 'updating', 'running'])
    const { client, slept, updates } = clientOf({ get })

    await sleepAgent37Instance({ client, id: 'inst-1', pollMs: 1 })

    expect(slept).toEqual(['inst-1'])
    expect(updates).toEqual([])
  })

  it('repairs a crash-looping container before it sleeps it', async () => {
    const { get } = statusesOf(['running'])
    let reads = 0
    const { client, slept, updates } = clientOf({
      get,
      logs: () => {
        reads += 1
        return logsOf(reads === 1 ? { ...HEALTHY, running: false, restart_count: 5 } : HEALTHY)
      },
    })

    await sleepAgent37Instance({ client, id: 'inst-1' })

    expect(updates).toEqual(['inst-1'])
    expect(slept).toEqual(['inst-1'])
  })

  it('does nothing for an instance that is already asleep', async () => {
    const { get } = statusesOf(['sleeping'])
    const { client, slept, updates } = clientOf({ get })

    await sleepAgent37Instance({ client, id: 'inst-1' })

    expect(slept).toEqual([])
    expect(updates).toEqual([])
  })

  it('does nothing for an instance the platform already stopped', async () => {
    const { get } = statusesOf(['stopped'])
    const { client, slept, updates } = clientOf({ get })

    await sleepAgent37Instance({ client, id: 'inst-1' })

    expect(slept).toEqual([])
    expect(updates).toEqual([])
  })

  it('treats an instance that vanished as already asleep', async () => {
    const get: Agent37Client['get'] = async () => {
      throw new Agent37Error({ status: 404, code: 'not_found', retryable: false })
    }
    const { client, slept } = clientOf({ get })

    await expect(sleepAgent37Instance({ client, id: 'inst-1' })).resolves.toBeUndefined()
    expect(slept).toEqual([])
  })
})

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

describe('agent37SleptForMsOf', () => {
  it('measures the sleep from slept_at of an instance that is asleep', () => {
    const instance = { id: 'inst-1', status: 'sleeping' as const, url: '', slept_at: 1_796_107_687 }
    expect(agent37SleptForMsOf({ instance, atMs: 1_796_107_687_000 + 900_000 })).toBe(900_000)
  })

  it('answers undefined for a running instance and for one with no slept_at', () => {
    const running = { id: 'inst-1', status: 'running' as const, url: '', slept_at: 1_796_107_687 }
    const unknown = { id: 'inst-1', status: 'sleeping' as const, url: '' }
    expect(agent37SleptForMsOf({ instance: running, atMs: 1_796_200_000_000 })).toBeUndefined()
    expect(agent37SleptForMsOf({ instance: unknown, atMs: 1_796_200_000_000 })).toBeUndefined()
  })
})

describe('readyAgent37Instance', () => {
  it('starts a sleeping instance and waits for it to run', async () => {
    const { get } = statusesOf(['sleeping', 'running'])
    const { client, started } = clientOf({ get })

    expect(await readyAgent37Instance({ client, id: 'inst-1' })).toBe(EPodStart.Woke)

    expect(started).toEqual(['inst-1'])
  })

  it('reports how long the instance slept before the wake', async () => {
    const sleptAt = 1_796_107_687
    const atMs = sleptAt * 1000 + 7 * 3_600_000
    let reads = 0
    const get: Agent37Client['get'] = async ({ id }) => {
      reads += 1
      return {
        id,
        status: reads === 1 ? 'sleeping' : 'running',
        url: `https://${id}.agent37.app`,
        slept_at: sleptAt,
      }
    }
    const { client } = clientOf({ get })
    const reports: Agent37RunningReport[] = []

    const start = await readyAgent37Instance({
      client,
      id: 'inst-1',
      wallNow: () => atMs,
      onRunning: (report) => void reports.push(report),
    })

    expect(start).toBe(EPodStart.Woke)
    expect(reports[0]?.sleptForMs).toBe(7 * 3_600_000)
  })

  it('reports no sleep for an instance that was already awake', async () => {
    const { get } = statusesOf(['running'])
    const { client } = clientOf({ get })
    const reports: Agent37RunningReport[] = []

    await readyAgent37Instance({
      client,
      id: 'inst-1',
      onRunning: (report) => void reports.push(report),
    })

    expect(reports[0]?.sleptForMs).toBeUndefined()
  })

  it('fails an asleep instance Agent37 stamped with a fresh reason, without calling start', async () => {
    const stampedAt = 1_796_236_934
    const reason: Agent37StatusReason = {
      code: 'timeout',
      operation: 'start',
      message: 'The operation timed out',
      at: stampedAt,
    }
    const { get } = statusesOf(['sleeping'])
    const { client, started } = clientOf({
      get: async (args) => ({ ...(await get(args)), status_reason: reason }),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: stampedAt * 1000 - 1_000,
    })

    await expect(waking).rejects.toThrow('Agent37 could not start this sandbox (timeout on start)')
    expect(started).toEqual([])
  })

  it('starts an asleep instance whose status reason predates the wake', async () => {
    const stampedAt = 1_796_236_934
    const reason: Agent37StatusReason = { code: 'timeout', operation: 'start', at: stampedAt }
    const { get } = statusesOf(['sleeping', 'running'])
    let reads = 0
    const { client, started } = clientOf({
      get: async (args) => {
        reads += 1
        return { ...(await get(args)), ...(reads === 1 ? { status_reason: reason } : {}) }
      },
    })

    expect(
      await readyAgent37Instance({
        client,
        id: 'inst-1',
        pollMs: 1,
        wakeStartedAtMs: stampedAt * 1000 + 60_000,
      }),
    ).toBe(EPodStart.Woke)
    expect(started).toEqual(['inst-1'])
  })

  it('keeps a start in flight while a read shows waking with an older reason', async () => {
    const reason: Agent37StatusReason = {
      code: 'timeout',
      operation: 'start',
      message: 'The operation timed out',
      at: 1_796_236_934,
    }
    const { get } = statusesOf(['sleeping', 'waking', 'running'])
    let reads = 0
    const { client } = clientOf({
      get: async (args) => {
        reads += 1
        return { ...(await get(args)), ...(reads >= 2 ? { status_reason: reason } : {}) }
      },
    })
    const starting: Agent37Client = { ...client, start: () => new Promise(() => undefined) }

    const waking = readyAgent37Instance({
      client: starting,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: 1_796_236_934_000 + 60_000,
    })

    expect(await waking).toBe(EPodStart.Woke)
  })

  it('repairs a wedged running instance instead of probing it', async () => {
    const { get } = statusesOf(['running'])
    let reads = 0
    const { client, updates, started } = clientOf({
      get,
      logs: () => {
        reads += 1
        return logsOf(reads === 1 ? { ...HEALTHY, running: false, restart_count: 5 } : HEALTHY)
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1' })).toBe(EPodStart.Repaired)

    expect(updates).toEqual(['inst-1'])
    expect(started).toEqual([])
  })
})

describe('agent37StartOf', () => {
  it('reports a fresh instance as created over anything else', () => {
    expect(agent37StartOf({ created: true, ready: EPodStart.Repaired, repairedLater: true })).toBe(
      EPodStart.Created,
    )
  })

  it('reports a repair over the wake that preceded it', () => {
    expect(agent37StartOf({ created: false, ready: EPodStart.Woke, repairedLater: true })).toBe(
      EPodStart.Repaired,
    )
  })

  it('keeps the ready verdict when nothing was repaired later', () => {
    expect(agent37StartOf({ created: false, ready: EPodStart.Running, repairedLater: false })).toBe(
      EPodStart.Running,
    )
  })
})
