import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'

import { EJobKind, EKpiBetter, ESessionStatus } from '@dltech/atlas-core'

import {
  factoryJobFixture,
  factoryRunFixture,
  factoryShippedFixture,
  factoryViewFixture,
} from '../factory-fixtures'
import {
  buttonIn,
  callsTo,
  mountFactory,
  press,
  pressBeforeRendering,
  serveFactory,
  unmountFactory,
} from './factory-dom'

const pushed: string[] = []

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: (href: string) => pushed.push(href), replace: () => {} }),
  useParams: () => ({ projectId: 'harbor', routineId: 'rt-test-health' }),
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
})

const kpi = {
  key: 'flaky',
  label: 'Flaky tests',
  unit: '',
  better: EKpiBetter.Lower,
  target: null,
  points: [
    { at: '2026-12-30T07:00:00.000Z', value: 9 },
    { at: '2027-01-01T07:00:00.000Z', value: 4 },
  ],
}

const serveJob = (replies: Record<string, () => unknown> = {}) => {
  const job = factoryJobFixture({ kpis: [kpi] })
  return serveFactory({
    'factory.read': () =>
      factoryViewFixture({
        jobs: [job],
        shipped: [
          factoryShippedFixture,
          { ...factoryShippedFixture, number: 9, title: 'Of another job', routineId: 'rt-other' },
        ],
      }),
    'routines.runs': () => ({ runs: [] }),
    ...replies,
  })
}

const mountRoute = async (): Promise<HTMLElement> => {
  const { FactoryJobRoute } = await import('../factory-job-route')
  return mountFactory(<FactoryJobRoute />)
}

describe('FactoryJobRoute', () => {
  it('shows the schedule, KPIs and shipped work of one job', async () => {
    serveJob()
    const host = await mountRoute()

    expect(host.querySelector('h1')?.textContent).toBe('Test health')
    expect(host.textContent).toContain('Every day at 07:00 · UTC')
    expect(host.textContent).toContain('Flaky tests')
    expect(host.textContent).toContain('Cache the install step')
    expect(host.textContent).not.toContain('Of another job')
    expect(host.querySelector('a[href="/factory/harbor"]')?.textContent).toBe('Harbor Hosting')
  })

  it('names a failed run and offers to retry it', async () => {
    const failed = factoryJobFixture({
      lastRun: factoryRunFixture({ state: ESessionStatus.Failed, reason: 'The sandbox stopped.' }),
    })
    serveJob({ 'factory.read': () => factoryViewFixture({ jobs: [failed] }) })
    const host = await mountRoute()

    expect(host.textContent).toContain('The sandbox stopped.')
    expect(buttonIn(host, 'Retry job')).toBeDefined()
    expect(host.textContent).toContain('No readings yet. The job can track up to three KPIs.')
  })

  it('starts one run for two quick presses, of Run now or Retry job', async () => {
    const failed = factoryJobFixture({
      lastRun: factoryRunFixture({ state: ESessionStatus.Failed, reason: 'The sandbox stopped.' }),
    })
    const calls = serveJob({
      'factory.read': () => factoryViewFixture({ jobs: [failed] }),
      'routines.runNow': () => ({ sessionId: 's-new' }),
    })
    const host = await mountRoute()
    const runNow = buttonIn(host, 'Run now')

    await pressBeforeRendering(runNow, runNow, buttonIn(host, 'Retry job'))

    expect(callsTo({ calls, procedure: 'routines.runNow' })).toHaveLength(1)
  })

  it('offers no runs button that would go nowhere on the job page', async () => {
    const failed = factoryJobFixture({
      lastRun: factoryRunFixture({ outcome: 'failed', sessionId: null, state: null }),
    })
    serveJob({ 'factory.read': () => factoryViewFixture({ jobs: [failed] }) })
    const host = await mountRoute()

    expect(buttonIn(host, 'Retry job')).toBeDefined()
    expect(() => buttonIn(host, 'View runs')).toThrow()
  })

  it('pauses the job from the edit sheet without touching its schedule', async () => {
    const calls = serveJob({ 'routines.update': () => factoryJobFixture().routine })
    await mountRoute()

    await press(buttonIn(document.body, 'Edit'))
    const enabled = document.body.querySelector<HTMLElement>('[role="switch"]')
    if (enabled === null) throw new Error('no switch')
    await press(enabled)
    await press(buttonIn(document.body, 'Save changes'))

    const sent = callsTo({ calls, procedure: 'routines.update' })
    expect(sent.map((call) => call.body)).toEqual([{ routineId: 'rt-test-health', enabled: false }])
  })

  it('shows what the job will be told', async () => {
    serveJob({ 'routines.runPrompt': () => ({ prompt: 'Your job is Test health.' }) })
    await mountRoute()

    await press(buttonIn(document.body, 'Edit'))
    await press(buttonIn(document.body, 'What this job will be told'))

    expect(document.body.textContent).toContain('Your job is Test health.')
  })

  it('says what a removal deletes, then goes back to the project', async () => {
    const calls = serveJob({ 'routines.remove': () => ({ ok: true }) })
    await mountRoute()

    await press(buttonIn(document.body, 'Edit'))
    await press(buttonIn(document.body, 'Remove job'))
    expect(document.body.textContent).toContain('backlog items stay')
    expect(callsTo({ calls, procedure: 'routines.remove' })).toHaveLength(0)

    const confirm = document.body.querySelector('[role="alertdialog"]')
    if (confirm === null) throw new Error('no confirmation')
    await press(buttonIn(confirm, 'Remove job'))

    expect(callsTo({ calls, procedure: 'routines.remove' })).toHaveLength(1)
    expect(pushed).toEqual(['/factory/harbor'])
  })

  it('requires instructions for a custom job', async () => {
    const custom = factoryJobFixture({ kind: EJobKind.Custom, instructions: 'Check invoices.' })
    serveJob({ 'factory.read': () => factoryViewFixture({ jobs: [custom] }) })
    await mountRoute()

    await press(buttonIn(document.body, 'Edit'))

    expect(document.body.querySelector('textarea')?.required).toBe(true)
  })

  it('says a job that no longer exists is gone', async () => {
    serveJob({ 'factory.read': () => factoryViewFixture({ jobs: [] }) })
    const host = await mountRoute()

    expect(host.textContent).toContain('This job is gone')
  })
})
