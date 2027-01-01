import { ESessionStatus } from '@dltech/atlas-core'
import type { FactoryJob, FactoryProjectSummary } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  expoRouterMock,
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'

const nothing = () => null
const box = ({ children }: { children?: ReactNode }) => createElement('div', null, children)

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', lucideNativeMock)
mock.module('expo-router', expoRouterMock)
mock.module('@dltech/atlas-ui-native', () => ({
  ...uiNativeMock(),
  Card: box,
  CardRow: box,
  Separator: nothing,
  KpiTrendLine: nothing,
  Text: ({ children, color }: { children?: ReactNode; color?: string }) =>
    createElement('span', { 'data-color': color }, children),
  Button: ({ label, variant }: { label: string; variant?: string }) =>
    createElement('button', { type: 'button', 'data-variant': variant ?? 'default' }, label),
}))

const { semantic, EColorScheme } = await import('@dltech/atlas-ui/tokens')
const { factoryStatusOf } = await import('@dltech/atlas-client/factory')
const { ERoutineRunState } = await import('@dltech/atlas-client/routines')
const { FactoryJobsSection } = await import('../factory-jobs-section')
const { StatusCard } = await import('../../routine-parts/status-card')
const { factoryProjectRowsOf } = await import('../list/factory-list-rows')
const { RunRow } = await import('../../routine-parts/run-row')

const AMBER = semantic[EColorScheme.Dark].warning
const AT = '2027-01-01T08:00:00.000Z'
const NOW = Date.parse('2027-01-01T12:00:00.000Z')

const waitingRun = {
  runId: 'run-1',
  at: AT,
  outcome: 'started' as const,
  reason: null,
  sessionId: 's-1',
  state: ESessionStatus.WaitingForOperator,
}

const job: FactoryJob = {
  routine: {
    routineId: 'rt-deps',
    projectId: 'p1',
    name: 'Dependencies',
    prompt: '',
    cron: '0 8 * * *',
    timezone: 'UTC',
    once: false,
    publisher: 'atlas-bot' as FactoryJob['routine']['publisher'],
    enabled: true,
    model: null,
    effort: null,
    fast: null,
    nextRunAt: '2027-01-02T08:00:00.000Z',
    lastRunAt: AT,
    lastSessionId: 's-1',
    createdAt: AT,
    updatedAt: AT,
    kpis: [],
  },
  instructions: '',
  nextRunAt: '2027-01-02T08:00:00.000Z',
  lastRun: waitingRun,
}

const summary: FactoryProjectSummary = {
  projectId: 'p1',
  projectName: 'Harbor',
  factory: { enabled: true },
  shipped: 0,
  inReview: 0,
  decisions: 0,
  nextRunAt: '2027-01-02T08:00:00.000Z',
  failedJobs: [],
  lastRuns: [{ ...waitingRun, routineId: 'rt-deps', name: 'Dependencies' }],
}

const rendered = async (node: ReactNode): Promise<HTMLElement> => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  await act(async () => createRoot(host).render(node))
  return host
}

const amberIn = (host: HTMLElement): (string | null)[] =>
  [...host.querySelectorAll(`[data-color="${AMBER}"]`)].map((node) => node.textContent)

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})

describe('a factory run that waits for the operator', () => {
  it('names its job on the row of the project, as plainly as a failure', () => {
    const row = factoryProjectRowsOf({
      projects: [summary],
      routines: [],
      sessions: [],
      now: NOW,
      timeZone: 'UTC',
    })[0]

    expect(row?.line).toBe('Dependencies is waiting for you')
    expect(row?.alerting).toBe(true)
  })

  it('says so in amber in the run history', async () => {
    const host = await rendered(
      <RunRow
        run={{ ...waitingRun, state: ERoutineRunState.Waiting }}
        timeZone="UTC"
        onOpenSession={nothing}
      />,
    )

    expect(amberIn(host)).toEqual(['Waiting for you'])
  })

  it('says so in amber on the row of its job', async () => {
    const host = await rendered(<FactoryJobsSection jobs={[job]} onOpen={nothing} />)

    expect(amberIn(host)).toEqual(['Waiting for you'])
    expect(host.querySelector('[aria-label]')?.getAttribute('aria-label')).toContain(
      'Waiting for you',
    )
  })

  it('offers its session first on the card of the project', async () => {
    const status = factoryStatusOf({
      jobs: [job],
      decisionCount: 0,
      shippedCount: 0,
      now: NOW,
      timeZone: 'UTC',
    })
    if (status === null) throw new Error('no status')
    const host = await rendered(
      <StatusCard
        status={status}
        retryLabel="Retry job"
        onRetry={nothing}
        onOpenSession={nothing}
      />,
    )

    expect(host.textContent).toContain('Dependencies is waiting for you')
    const button = host.querySelector('button')
    expect(button?.textContent).toBe('Open session')
    expect(button?.getAttribute('data-variant')).toBe('default')
  })
})
