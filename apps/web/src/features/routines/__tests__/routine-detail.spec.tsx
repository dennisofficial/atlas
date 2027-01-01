import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { EBacklogState, EKpiBetter, ESessionStatus } from '@dltech/atlas-core'
import type { BacklogItemSummary, Routine, RoutineRunRow } from '@dltech/atlas-protocol'

import { factoryItemFixture, factoryJobFixture } from '@/features/factory/factory-fixtures'
import {
  buttonIn,
  callsTo,
  mountFactory,
  press,
  pressBeforeRendering,
  serveFactory,
  unmountFactory,
} from '@/features/factory/__tests__/factory-dom'

const pushed: string[] = []

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: (href: string) => pushed.push(href), replace: () => {} }),
}))

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(async () => {
  pushed.length = 0
  await unmountFactory()
  window.localStorage.clear()
})

const hoursAgo = (hours: number): string => new Date(Date.now() - hours * 3_600_000).toISOString()

const routineOf = (over: Partial<Routine> = {}): Routine => ({
  ...factoryJobFixture({
    name: 'Nightly triage',
    kpis: [
      {
        key: 'flaky',
        label: 'Flaky tests',
        unit: '',
        better: EKpiBetter.Lower,
        target: 2,
        points: [{ at: '2027-01-01T07:00:00.000Z', value: 4 }],
      },
    ],
  }).routine,
  jobKind: null,
  prompt: 'Sweep the flaky tests.',
  ...over,
})

const runOf = (over: Partial<RoutineRunRow> = {}): RoutineRunRow => ({
  runId: 'run-1',
  scheduledFor: hoursAgo(1),
  at: hoursAgo(1),
  outcome: 'started',
  reason: null,
  sessionId: 's-run',
  state: ESessionStatus.Idle,
  ...over,
})

const mountDetail = async (
  args: {
    routine?: Routine
    runs?: readonly RoutineRunRow[]
    items?: readonly BacklogItemSummary[]
  } = {},
) => {
  const items = args.items ?? []
  const calls = serveFactory({
    'projects.list': () => [{ id: 'harbor', name: 'Harbor Hosting' }],
    'routines.runs': () => ({ runs: args.runs ?? [] }),
    'routines.list': () => ({ routines: [] }),
    'routines.update': () => args.routine ?? routineOf(),
    'routines.runNow': () => ({ sessionId: 's-new' }),
    'routines.removeKpi': () => args.routine ?? routineOf(),
    'backlog.list': () => ({ items, total: items.length }),
    'models.list': () => ({ providers: [] }),
    'accounts.list': () => [],
  })
  const { RoutineDetail } = await import('../routine-detail')
  const host = await mountFactory(<RoutineDetail routine={args.routine ?? routineOf()} />)
  return { host, calls }
}

const textOf = (host: ParentNode): string => host.textContent ?? ''

const ENABLED_SWITCH = '[role="switch"][aria-label="Run on schedule"]'

describe('RoutineDetail', () => {
  it('names the project in the header and the routine with its schedule', async () => {
    const { host } = await mountDetail()

    expect(host.querySelector('header')?.textContent).toContain('Routines · Harbor Hosting')
    expect(host.querySelector('h1')?.textContent).toBe('Nightly triage')
    expect(textOf(host)).toContain('Every day at 07:00 · UTC')
  })

  it('keeps the prompt and the facts in a closed section at the bottom', async () => {
    const { host } = await mountDetail()
    const text = textOf(host)
    const details = host.querySelector('details')

    expect(details?.open).toBe(false)
    expect(details?.textContent).toContain('Sweep the flaky tests.')
    const facts = [...(details?.querySelectorAll('dt') ?? [])].map((term) => term.textContent)
    expect(facts).toEqual(['Schedule', 'Next run', 'Project', 'Publishes as', 'Model'])
    expect(text.indexOf('Flaky tests')).toBeLessThan(text.indexOf('Backlog'))
    expect(text.indexOf('Backlog')).toBeLessThan(text.indexOf('Recent runs'))
    expect(text.indexOf('Recent runs')).toBeLessThan(text.indexOf('Sweep the flaky tests.'))
  })

  it('shows the target of a KPI, and removes it only after a confirmation', async () => {
    const { host, calls } = await mountDetail()

    expect(textOf(host)).toContain('target ≤ 2')
    await press(buttonIn(host, 'Actions for Flaky tests'))
    const remove = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (entry) => entry.textContent === 'Remove',
    )
    if (remove === undefined) throw new Error('no remove item')
    await press(remove)
    expect(callsTo({ calls, procedure: 'routines.removeKpi' })).toHaveLength(0)
    await press(buttonIn(document.querySelector('[role="alertdialog"]') ?? host, 'Remove'))

    expect(callsTo({ calls, procedure: 'routines.removeKpi' })[0]?.body).toMatchObject({
      key: 'flaky',
    })
  })

  it('says a routine has no KPIs yet, and hides them when the API sends none', async () => {
    const { host } = await mountDetail({ routine: routineOf({ kpis: [] }) })
    expect(textOf(host)).toContain('No readings yet. The routine can track up to three KPIs.')
    await unmountFactory()

    const older = await mountDetail({ routine: routineOf({ kpis: undefined }) })
    expect(textOf(older.host)).not.toContain('KPIs')
  })

  it('shows why a run failed and retries it', async () => {
    const runs = [runOf({ state: ESessionStatus.Failed, reason: 'The registry timed out.' })]
    const { host } = await mountDetail({ runs })

    expect(textOf(host)).toContain('Nightly triage failed at')
    expect(textOf(host)).toContain('The registry timed out.')
    await press(buttonIn(host, 'Retry run'))

    expect(pushed).toEqual(['/sessions/s-new'])
  })

  it('starts one run for two quick presses, of Run now or Retry run', async () => {
    const runs = [runOf({ state: ESessionStatus.Failed, reason: 'The registry timed out.' })]
    const { host, calls } = await mountDetail({ runs })
    const runNow = buttonIn(host, 'Run now')
    const retry = buttonIn(host, 'Retry run')

    await pressBeforeRendering(runNow, runNow, retry)

    expect(callsTo({ calls, procedure: 'routines.runNow' })).toHaveLength(1)
  })

  it('says a run waits for the operator, also after a later run was skipped as busy', async () => {
    const runs = [
      runOf({ runId: 'run-2', outcome: 'skipped-busy', sessionId: null, state: null }),
      runOf({ state: ESessionStatus.WaitingForOperator }),
    ]
    const { host } = await mountDetail({ runs })

    expect(textOf(host)).toContain('Nightly triage is waiting for you')
    expect(textOf(host)).toContain('Waiting for you')
    expect(host.querySelector('a[href="/sessions/s-run"]')?.textContent).toContain('Open session')
  })

  it('resumes a paused routine from its status card', async () => {
    const { host, calls } = await mountDetail({ routine: routineOf({ enabled: false }) })

    expect(textOf(host)).toContain('Routine is paused')
    await press(buttonIn(host, 'Resume'))

    expect(callsTo({ calls, procedure: 'routines.update' })[0]?.body).toMatchObject({
      enabled: true,
    })
  })

  it('opens the schedule of a finished one-time routine', async () => {
    const routine = routineOf({
      once: true,
      enabled: false,
      nextRunAt: hoursAgo(2),
      lastRunAt: hoursAgo(1),
    })
    const { host } = await mountDetail({ routine })

    expect(textOf(host)).toContain('This one-time routine is finished')
    await press(buttonIn(host, 'Edit schedule'))

    expect(document.body.textContent).toContain('Edit routine')
    expect(document.querySelector(ENABLED_SWITCH) === null).toBe(true)
  })

  it('pauses a routine from the edit sheet', async () => {
    const { host, calls } = await mountDetail()

    await press(buttonIn(host, 'Edit'))
    const toggle = document.querySelector<HTMLElement>(ENABLED_SWITCH)
    if (toggle === null) throw new Error('no switch')
    await press(toggle)
    await press(buttonIn(document.body, 'Save routine'))

    expect(callsTo({ calls, procedure: 'routines.update' })[0]?.body).toMatchObject({
      enabled: false,
    })
  })

  it('lists what shipped, and the decisions above it', async () => {
    const shipped = factoryItemFixture({
      number: 3,
      title: 'Cache the install step',
      state: EBacklogState.Shipped,
      closedAt: hoursAgo(2),
    })
    const waiting = factoryItemFixture({
      number: 4,
      title: 'Drop the old runner',
      state: EBacklogState.NeedsDecision,
      decision: {
        question: 'Drop the old runner now?',
        options: ['Drop it', 'Keep it'],
        recommended: 'Drop it',
        why: 'Nothing uses it.',
        askedAt: hoursAgo(3),
        askedBy: null,
        answer: null,
      },
    })
    const { host, calls } = await mountDetail({ items: [shipped, waiting] })
    const text = textOf(host)

    expect(text).toContain('Shipped in the last 7 days')
    expect(text).toContain('Cache the install step')
    expect(text.indexOf('Drop the old runner now?')).toBeLessThan(text.indexOf('Shipped in the'))
    const asked = callsTo({ calls, procedure: 'backlog.list' }).map((call) =>
      decodeURIComponent(call.url),
    )
    expect(asked.some((url) => url.includes('"shipped"') && url.includes('rt-nightly'))).toBe(true)
  })

  it('links search and closed items of this routine', async () => {
    const { host } = await mountDetail()

    expect(
      host.querySelector('a[href="/projects/harbor/backlog?routine=rt-nightly-triage"]')
        ?.textContent,
    ).toBe('Search and closed items')
  })
})
