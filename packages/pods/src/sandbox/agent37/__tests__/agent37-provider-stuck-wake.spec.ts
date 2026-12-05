import { describe, expect, it, setSystemTime } from 'bun:test'

import { EPodStart } from '../../sandbox-provider'
import { EWakeFailure, EWakeStage, WakeFailedError } from '../../wake-failure'
import { Agent37Error, type Agent37Client } from '../agent37-client'
import { readyAgent37Instance } from '../agent37-ready'
import type {
  Agent37Health,
  Agent37Instance,
  Agent37Logs,
  Agent37Status,
  Agent37StatusReason,
} from '../agent37-types'

const START_STAMP_MS = 1_796_236_934_000
const START_TIMEOUT_AT = 1_796_236_934

const START_TIMEOUT: Agent37StatusReason = {
  code: 'timeout',
  message:
    'The operation timed out before the instance was ready. Try again, and contact support if it persists.',
  detail: 'host operation timed out after 1599557ms',
  operation: 'start',
  at: START_TIMEOUT_AT,
}

const HEALTHY: Agent37Health = {
  running: true,
  restart_count: 0,
  exit_code: null,
  oom_suspected: false,
}

const instanceOf = (
  status: Agent37Status,
  reason?: Agent37StatusReason | null,
  sleptAt?: number | null,
): Agent37Instance => ({
  id: 'inst-1',
  status,
  url: 'https://inst-1.agent37.app',
  ...(reason === undefined ? {} : { status_reason: reason }),
  ...(sleptAt === undefined ? {} : { slept_at: sleptAt }),
})

const clientOf = (args: {
  read: (seen: { count: number; started: boolean }) => Agent37Instance
}) => {
  const started: string[] = []
  const updates: string[] = []
  let count = 0
  let startCalled = false
  const logs = (): Agent37Logs => ({ logs: '', truncated: false, health: HEALTHY, fetched_at: 0 })
  const client: Agent37Client = {
    create: async () => {
      throw new Error('unused')
    },
    get: async ({ id }) => {
      const instance = args.read({ count, started: startCalled })
      count += 1
      return { ...instance, id }
    },
    list: async () => ({ data: [] }),
    remove: async () => undefined,
    sleep: async () => undefined,
    start: async ({ id }) => {
      started.push(id)
      startCalled = true
      return { id, status: 'running' }
    },
    resize: async ({ id }) => ({ id, status: 'running', url: '' }),
    update: async ({ id }) => {
      updates.push(id)
      return { id, status: 'updating' }
    },
    edit: async ({ id, metadata }) => ({ id, status: 'running', url: '', metadata }),
    logs: async () => logs(),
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
  return { client, started, updates }
}

describe('readyAgent37Instance on a provider-stuck wake', () => {
  it('keeps waiting on a waking instance whose reason is from an earlier attempt', async () => {
    const { client, started, updates } = clientOf({
      read: ({ count }) =>
        count < 3 ? instanceOf('waking', START_TIMEOUT) : instanceOf('running'),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(await waking).toBe(EPodStart.Running)
    expect(started).toEqual([])
    expect(updates).toEqual([])
  })

  it.each(['provisioning', 'starting', 'waking', 'updating', 'restarting'] as const)(
    'waits past 10 minutes of %s with a timeout reason and resolves once Agent37 reports running',
    async (status) => {
      const wakeAt = START_STAMP_MS
      const reason: Agent37StatusReason = { ...START_TIMEOUT, at: START_TIMEOUT_AT + 60 }
      let clock = 0
      let reads = 0
      const { client, started, updates } = clientOf({
        read: () => {
          reads += 1
          setSystemTime(new Date(wakeAt + reads * 6 * 60_000))
          return reads <= 5 ? instanceOf(status, reason) : instanceOf('running')
        },
      })

      try {
        const waking = await readyAgent37Instance({
          client,
          id: 'inst-1',
          pollMs: 1,
          monotonicNow: () => (clock += 6 * 60_000),
          wallNow: () => Date.now(),
          wakeStartedAtMs: wakeAt,
        })

        expect(waking).toBe(EPodStart.Running)
        expect(reads).toBe(6)
        expect(Date.now() - wakeAt).toBeGreaterThanOrEqual(30 * 60_000)
        expect(started).toEqual([])
        expect(updates).toEqual([])
      } finally {
        setSystemTime()
      }
    },
  )

  it('calls off the start call once a read reports the instance running', async () => {
    let starting = false
    let afterStart = 0
    const { client } = clientOf({
      read: () => {
        if (!starting) return instanceOf('sleeping')
        afterStart += 1
        return afterStart >= 2 ? instanceOf('running') : instanceOf('waking')
      },
    })
    const attempts: Array<string | undefined> = []
    const startingClient: Agent37Client = {
      ...client,
      start: async ({ id, retryUntil }) => {
        starting = true
        for (;;) {
          if (retryUntil?.aborted === true) throw new Error('the start was called off')
          attempts.push(id)
          await new Promise((resolve) => setTimeout(resolve, 1))
        }
      },
    }

    const waking = readyAgent37Instance({ client: startingClient, id: 'inst-1', pollMs: 1 })

    expect(await waking).toBe(EPodStart.Woke)
    const atVerdict = attempts.length
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(attempts).toHaveLength(atVerdict)
  })

  it('fails the wake at once when the start leaves the instance asleep with a fresh reason', async () => {
    const { client } = clientOf({
      read: ({ started: startCalled }) =>
        startCalled
          ? instanceOf('sleeping', START_TIMEOUT, START_TIMEOUT_AT)
          : instanceOf('sleeping'),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    await expect(waking).rejects.toThrow('Agent37 could not start this sandbox')
  })

  it('starts an instance that went to sleep before Agent37 stamped the reason', async () => {
    const { client, started } = clientOf({
      read: ({ started: startCalled }) =>
        startCalled ? instanceOf('running') : instanceOf('sleeping', { ...START_TIMEOUT, at: 1 }),
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(await waking).toBe(EPodStart.Woke)
    expect(started).toEqual(['inst-1'])
  })

  it('starts again when Agent37 puts the instance back to sleep with no fresh reason', async () => {
    let afterStart = 0
    const { client, started } = clientOf({
      read: ({ started: startCalled }) => {
        if (!startCalled) return instanceOf('sleeping')
        afterStart += 1
        return afterStart >= 2 ? instanceOf('running') : instanceOf('sleeping')
      },
    })

    const waking = readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(await waking).toBe(EPodStart.Woke)
    expect(started).toEqual(['inst-1', 'inst-1'])
  })

  it('keeps waiting on a waking instance that carries no reason', async () => {
    let reads = 0
    const { client } = clientOf({
      read: () => {
        reads += 1
        return instanceOf(reads >= 3 ? 'running' : 'waking')
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).toBe(EPodStart.Running)
    expect(reads).toBe(3)
  })

  it('never fails a resize', async () => {
    let reads = 0
    const { client } = clientOf({
      read: () => {
        reads += 1
        return instanceOf(reads >= 3 ? 'running' : 'updating')
      },
    })

    expect(await readyAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).toBe(EPodStart.Running)
  })

  it('fails a settled instance that Agent37 reports as failed instead of reporting it running', async () => {
    const { client } = clientOf({ read: () => instanceOf('failed', START_TIMEOUT) })

    const failure = await readyAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(WakeFailedError)
    expect((failure as WakeFailedError).report).toMatchObject({
      reason: EWakeFailure.Provider,
      stage: EWakeStage.Instance,
    })
  })
})

describe('readyAgent37Instance on a start that does not take', () => {
  it('fails at once on a refusal the account cannot change', async () => {
    let starts = 0
    const { client } = clientOf({ read: () => instanceOf('sleeping') })
    const refused: Agent37Client = {
      ...client,
      start: async () => {
        starts += 1
        throw new Agent37Error({ status: 409, code: 'capacity_unavailable', retryable: false })
      },
    }

    const failure = await readyAgent37Instance({
      client: refused,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Agent37Error)
    expect((failure as Agent37Error).code).toBe('capacity_unavailable')
    expect(starts).toBe(1)
  })

  it('keeps polling after a start call times out', async () => {
    let starts = 0
    const { client } = clientOf({ read: () => instanceOf(starts >= 2 ? 'running' : 'sleeping') })
    const timingOut: Agent37Client = {
      ...client,
      start: async () => {
        starts += 1
        throw new DOMException('The operation timed out', 'TimeoutError')
      },
    }

    const start = await readyAgent37Instance({
      client: timingOut,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    })

    expect(start).toBe(EPodStart.Woke)
    expect(starts).toBe(2)
  })

  it('reports a refusal that lands after several asleep reads, having started once', async () => {
    let starts = 0
    const { client } = clientOf({ read: () => instanceOf('sleeping') })
    const refusedLater: Agent37Client = {
      ...client,
      start: async () => {
        starts += 1
        await new Promise((resolve) => setTimeout(resolve, 15))
        throw new Agent37Error({ status: 409, code: 'capacity_unavailable', retryable: false })
      },
    }

    const failure = await readyAgent37Instance({
      client: refusedLater,
      id: 'inst-1',
      pollMs: 1,
      wakeStartedAtMs: START_STAMP_MS,
    }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Agent37Error)
    expect((failure as Agent37Error).code).toBe('capacity_unavailable')
    expect(starts).toBe(1)
  })

  it('waits out an asleep read while the start call is still in flight', async () => {
    let starts = 0
    let answered = false
    const { client } = clientOf({
      read: () => instanceOf(answered ? 'running' : 'sleeping'),
    })
    const slowStart: Agent37Client = {
      ...client,
      start: async ({ id }) => {
        starts += 1
        await new Promise((resolve) => setTimeout(resolve, 10))
        answered = true
        return { id, status: 'starting' }
      },
    }

    const start = await readyAgent37Instance({ client: slowStart, id: 'inst-1', pollMs: 1 })

    expect(start).toBe(EPodStart.Woke)
    expect(starts).toBe(1)
  })

  it('re-issues a start at most once per poll window and logs each re-issue once', async () => {
    const startedAt: number[] = []
    const lines: string[] = []
    const { client } = clientOf({
      read: () => instanceOf(startedAt.length >= 3 ? 'running' : 'sleeping'),
    })
    const counting: Agent37Client = {
      ...client,
      start: async ({ id }) => {
        startedAt.push(performance.now())
        return { id, status: 'sleeping' }
      },
    }

    const start = await readyAgent37Instance({
      client: counting,
      id: 'inst-1',
      pollMs: 5,
      wakeStartedAtMs: START_STAMP_MS,
      log: (line) => lines.push(line),
    })

    expect(start).toBe(EPodStart.Woke)
    expect(startedAt).toHaveLength(3)
    expect((startedAt[2] ?? 0) - (startedAt[0] ?? 0)).toBeGreaterThanOrEqual(150)
    expect(lines.filter((line) => line.includes('starting it again'))).toHaveLength(2)
  })
})
