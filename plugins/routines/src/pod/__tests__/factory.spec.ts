import { describe, expect, it } from 'bun:test'

import { EDataSource, EJobKind, EMergePolicy, ESessionStatus, toThreadId } from '@dltech/atlas-core'
import type { PodFactory } from '@dltech/atlas-plugin-sdk'
import type { FactoryView } from '@dltech/atlas-protocol'

import { routinesPod } from '..'
import { fakeRoutines, invoke, REFUSAL, rig, routineRow, textOf } from './support'

const view = (patch: Partial<FactoryView> = {}): FactoryView => ({
  projectId: 'p1',
  projectName: 'shop',
  factory: { enabled: true },
  repositories: [{ repo: 'acme/shop', policy: EMergePolicy.Manual }],
  openWorkLimit: 3,
  jobs: [
    {
      routine: routineRow({ routineId: 'j1', name: 'Test health', jobKind: EJobKind.TestHealth }),
      instructions: 'only the api tests',
      nextRunAt: '2027-01-02T07:00:00.000Z',
      lastRun: {
        runId: 'run-1',
        at: '2027-01-01T07:00:00.000Z',
        outcome: 'started',
        reason: null,
        sessionId: 'session-9',
        state: ESessionStatus.Preparing,
      },
    },
  ],
  shipped: [],
  shippedTotal: 0,
  missingSources: [EDataSource.Posthog],
  ...patch,
})

const fakeFactory = (current: FactoryView = view()) => {
  const calls: { op: string; input?: unknown }[] = []
  const port: PodFactory = {
    read: async () => {
      calls.push({ op: 'read' })
      return current
    },
    turnOn: async (input) => {
      calls.push({ op: 'turnOn', input })
      return current
    },
    turnOff: async () => {
      calls.push({ op: 'turnOff' })
      return { ...current, factory: { enabled: false } }
    },
    change: async (input) => {
      calls.push({ op: 'change', input })
      return current
    },
    addJob: async (input) => {
      calls.push({ op: 'addJob', input })
      return routineRow({ routineId: 'j2', name: 'Docs', jobKind: EJobKind.Docs })
    },
  }
  return { port, calls }
}

const factoryTool = (factory: PodFactory) => {
  const { ctx } = rig({ ...fakeRoutines().port, factory })
  const tool = routinesPod.tools?.(ctx).find((candidate) => candidate.name === 'factory')
  if (tool === undefined) throw new Error('no factory tool')
  return (input: unknown) =>
    tool.invoke({
      input,
      signal: new AbortController().signal,
      idempotencyKey: 'k',
      projectDirectory: '/work',
      threadId: toThreadId('t1'),
    })
}

describe('the factory tool', () => {
  it('reads the state, the policies, the jobs and what is not connected', async () => {
    const text = textOf(await factoryTool(fakeFactory().port)({ action: 'read' }))

    expect(text).toContain('Software factory of shop: on.')
    expect(text).toContain('acme/shop (manual)')
    expect(text).toContain('Limit on open work: 3.')
    expect(text).toContain('j1')
    expect(text).toContain('test-health')
    expect(text).toContain('next 2027-01-02T07:00:00.000Z')
    expect(text).toContain('session-9')
    expect(text).toContain('only the api tests')
    expect(text).toContain('Not connected: PostHog.')
  })

  it('says when the project has no factory', async () => {
    const empty = view({ factory: null, jobs: [], missingSources: [] })

    const text = textOf(await factoryTool(fakeFactory(empty).port)({ action: 'read' }))

    expect(text).toContain('Software factory of shop: not set up.')
    expect(text).toContain('No jobs.')
  })

  it('turns the factory on with the named jobs, policies and limit', async () => {
    const factory = fakeFactory()

    await factoryTool(factory.port)({
      action: 'on',
      timezone: 'Europe/London',
      jobs: [{ kind: 'test-health' }, { kind: 'docs', enabled: false }],
      repositories: [{ repo: 'acme/shop', policy: 'when-green' }],
      openWorkLimit: null,
    })

    expect(factory.calls).toEqual([
      {
        op: 'turnOn',
        input: {
          timezone: 'Europe/London',
          jobs: [{ kind: 'test-health' }, { kind: 'docs', enabled: false }],
          repositories: [{ repo: 'acme/shop', policy: 'when-green' }],
          openWorkLimit: null,
        },
      },
    ])
  })

  it('leaves the jobs out when the call lists none', async () => {
    const factory = fakeFactory()

    await factoryTool(factory.port)({ action: 'on', timezone: 'Europe/London' })

    expect(factory.calls).toEqual([{ op: 'turnOn', input: { timezone: 'Europe/London' } }])
  })

  it('turns the factory off', async () => {
    const factory = fakeFactory()

    const text = textOf(await factoryTool(factory.port)({ action: 'off' }))

    expect(factory.calls).toEqual([{ op: 'turnOff' }])
    expect(text).toContain('Software factory of shop: off.')
  })

  it('changes only the settings passed', async () => {
    const factory = fakeFactory()

    await factoryTool(factory.port)({ action: 'change', openWorkLimit: 5 })

    expect(factory.calls).toEqual([{ op: 'change', input: { openWorkLimit: 5 } }])
  })

  it('adds a job and names its routine', async () => {
    const factory = fakeFactory()

    const text = textOf(
      await factoryTool(factory.port)({
        action: 'add_job',
        timezone: 'Europe/London',
        kind: 'docs',
        cron: '0 10 * * 1',
      }),
    )

    expect(factory.calls).toEqual([
      { op: 'addJob', input: { timezone: 'Europe/London', kind: 'docs', cron: '0 10 * * 1' } },
    ])
    expect(text).toContain('j2')
  })

  it('refuses an action that misses what it needs', async () => {
    const factory = fakeFactory()
    const run = factoryTool(factory.port)

    expect(textOf(await run({ action: 'on' }))).toContain('needs timezone')
    expect(textOf(await run({ action: 'add_job', timezone: 'Europe/London' }))).toContain(
      'needs kind',
    )
    expect(textOf(await run({ action: 'change' }))).toContain('changes nothing')
    expect(factory.calls).toEqual([])
  })

  it('says why the control plane refused', async () => {
    const refusing: PodFactory = {
      ...fakeFactory().port,
      read: async () => {
        throw new Error(REFUSAL)
      },
    }

    const outcome = await factoryTool(refusing)({ action: 'read' })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain(REFUSAL)
  })
})

describe('a job in the routine tool', () => {
  const job = routineRow({
    routineId: 'j1',
    name: 'Test health',
    prompt: 'only the api tests',
    jobKind: EJobKind.TestHealth,
  })

  it('shows the job kind in the list', async () => {
    const { ctx } = rig(fakeRoutines({ routines: [job, routineRow()] }).port)

    const lines = textOf(await invoke({ ctx, input: { action: 'list' } })).split('\n')

    expect(lines[1]).toContain('factory job test-health')
    expect(lines[2]).not.toContain('factory job')
  })

  it('says a job run is told more than the stored prompt', async () => {
    const { ctx } = rig(fakeRoutines({ routines: [job] }).port)

    const text = textOf(await invoke({ ctx, input: { action: 'get', routineId: 'j1' } }))

    expect(text).toContain('Factory job test-health')
    expect(text).toContain('only the api tests')
  })
})
