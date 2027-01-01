import { EJobKind, EMergePolicy, EPublisher, ESessionStatus } from '@dltech/atlas-core'
import type {
  FactoryJob,
  FactoryProjectSummary,
  FactoryRun,
  FactoryView,
} from '@dltech/atlas-protocol'

export const AT = '2027-01-01T08:00:00.000Z'

export const NOW = Date.parse('2027-01-01T12:00:00.000Z')

export const runOf = (over: Partial<FactoryRun> = {}): FactoryRun => ({
  runId: 'run-1',
  at: AT,
  outcome: 'started',
  reason: null,
  sessionId: 's-1',
  state: ESessionStatus.Idle,
  ...over,
})

export const jobOf = (
  over: {
    kind?: EJobKind
    name?: string
    enabled?: boolean
    cron?: string
    instructions?: string
    nextRunAt?: string | null
    lastRun?: FactoryRun | null
    kpis?: FactoryJob['routine']['kpis']
  } = {},
): FactoryJob => {
  const kind = over.kind ?? EJobKind.TestHealth
  const name = over.name ?? 'Test health'
  const enabled = over.enabled ?? true
  return {
    routine: {
      routineId: `rt-${name}`,
      projectId: 'p1',
      name,
      prompt: over.instructions || 'Do the job.',
      cron: over.cron ?? '0 7 * * *',
      timezone: 'UTC',
      once: false,
      publisher: EPublisher.AtlasBot,
      enabled,
      model: null,
      effort: null,
      fast: null,
      nextRunAt: '2027-01-02T07:00:00.000Z',
      lastRunAt: null,
      lastSessionId: null,
      createdAt: AT,
      updatedAt: AT,
      kpis: over.kpis ?? [],
      jobKind: kind,
    },
    instructions: over.instructions ?? '',
    nextRunAt:
      over.nextRunAt === undefined ? (enabled ? '2027-01-02T07:00:00.000Z' : null) : over.nextRunAt,
    lastRun: over.lastRun ?? null,
  }
}

export const viewOf = (over: Partial<FactoryView> = {}): FactoryView => ({
  projectId: 'p1',
  projectName: 'Acme',
  factory: null,
  repositories: [{ repo: 'acme/app', policy: EMergePolicy.Manual }],
  openWorkLimit: 3,
  jobs: [],
  shipped: [],
  shippedTotal: 0,
  missingSources: [],
  ...over,
})

export const summaryOf = (over: Partial<FactoryProjectSummary> = {}): FactoryProjectSummary => ({
  projectId: 'p1',
  projectName: 'Acme',
  factory: { enabled: true },
  shipped: 0,
  inReview: 0,
  decisions: 0,
  nextRunAt: '2027-01-02T07:00:00.000Z',
  failedJobs: [],
  lastRuns: [],
  ...over,
})
