import {
  EBacklogPullRequestState,
  EBacklogState,
  EDataSource,
  EJobKind,
  EMergePolicy,
  EPublisher,
  ESessionStatus,
} from '@dltech/atlas-core'
import type {
  BacklogItemSummary,
  FactoryJob,
  FactoryRun,
  FactoryView,
} from '@dltech/atlas-protocol'

export const FIXTURE_NOW = Date.parse('2027-01-01T12:00:00.000Z')

const AT = '2027-01-01T07:02:00.000Z'
const NEXT = '2027-01-02T07:00:00.000Z'

export const factoryRunFixture = (over: Partial<FactoryRun> = {}): FactoryRun => ({
  runId: 'run-1',
  at: AT,
  outcome: 'started',
  reason: null,
  sessionId: 's-run',
  state: ESessionStatus.Idle,
  ...over,
})

export const factoryJobFixture = (
  over: {
    kind?: EJobKind
    name?: string
    enabled?: boolean
    cron?: string
    instructions?: string
    lastRun?: FactoryRun | null
    kpis?: FactoryJob['routine']['kpis']
  } = {},
): FactoryJob => {
  const name = over.name ?? 'Test health'
  const enabled = over.enabled ?? true
  return {
    routine: {
      routineId: `rt-${name.toLowerCase().replaceAll(' ', '-')}`,
      projectId: 'harbor',
      name,
      prompt: over.instructions ?? '',
      cron: over.cron ?? '0 7 * * *',
      timezone: 'UTC',
      once: false,
      publisher: EPublisher.AtlasBot,
      enabled,
      model: null,
      effort: null,
      fast: null,
      nextRunAt: NEXT,
      lastRunAt: null,
      lastSessionId: null,
      createdAt: AT,
      updatedAt: AT,
      kpis: over.kpis ?? [],
      jobKind: over.kind ?? EJobKind.TestHealth,
    },
    instructions: over.instructions ?? '',
    nextRunAt: enabled ? NEXT : null,
    lastRun: over.lastRun === undefined ? factoryRunFixture() : over.lastRun,
  }
}

export const factoryItemFixture = (over: Partial<BacklogItemSummary> = {}): BacklogItemSummary => ({
  projectId: 'harbor',
  number: 12,
  title: 'Retry the flaky checkout spec',
  routineId: 'rt-test-health',
  routineName: 'Test health',
  position: 1024,
  state: EBacklogState.Found,
  reason: null,
  basis: null,
  sessionId: null,
  holderTitle: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  sessions: { found: null, asked: null, worked: null },
  area: [],
  pullRequest: null,
  decision: null,
  createdAt: AT,
  updatedAt: AT,
  closedAt: null,
  ...over,
})

export const factoryShippedFixture = factoryItemFixture({
  number: 8,
  title: 'Cache the install step',
  state: EBacklogState.Shipped,
  sessions: { found: null, asked: null, worked: { sessionId: 's-ship', title: 'Cache' } },
  pullRequest: { repo: 'acme/harbor', number: 41, state: EBacklogPullRequestState.Merged },
  closedAt: AT,
})

export const factoryViewFixture = (over: Partial<FactoryView> = {}): FactoryView => ({
  projectId: 'harbor',
  projectName: 'Harbor Hosting',
  factory: { enabled: true },
  repositories: [{ repo: 'acme/harbor', policy: EMergePolicy.Manual }],
  openWorkLimit: 3,
  jobs: [
    factoryJobFixture(),
    factoryJobFixture({ kind: EJobKind.Dependencies, name: 'Dependencies', cron: '0 8 * * *' }),
  ],
  shipped: [factoryShippedFixture],
  shippedTotal: over.shipped?.length ?? 1,
  missingSources: [EDataSource.Posthog],
  ...over,
})

export const factoryNewViewFixture = (over: Partial<FactoryView> = {}): FactoryView =>
  factoryViewFixture({ factory: null, jobs: [], shipped: [], ...over })
