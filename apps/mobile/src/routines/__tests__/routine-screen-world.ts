import { createApiClient } from '@dltech/atlas-api-router'
import { unwrappedBodyOf } from '@dltech/atlas-api-router/testing'
import { EBacklogState, EPublisher, ESessionStatus } from '@dltech/atlas-core'
import type { BacklogItemSummary, Routine, RoutineRunRow } from '@dltech/atlas-protocol'

export const AT = '2027-01-01T08:00:00.000Z'

export const baseRoutine: Routine = {
  routineId: 'rt-1',
  projectId: 'p1',
  name: 'Dependency audit',
  prompt: 'Find unused packages.',
  cron: '0 9 * * *',
  timezone: 'UTC',
  once: false,
  publisher: EPublisher.AtlasBot,
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: '2099-01-02T09:00:00.000Z',
  lastRunAt: AT,
  lastSessionId: 's-1',
  createdAt: AT,
  updatedAt: AT,
  kpis: [],
}

export const runOf = (over: Partial<RoutineRunRow> = {}): RoutineRunRow => ({
  runId: 'run-1',
  scheduledFor: AT,
  at: AT,
  outcome: 'started',
  reason: null,
  sessionId: 's-1',
  state: ESessionStatus.Idle,
  ...over,
})

export const world = {
  routine: baseRoutine,
  runs: [runOf()],
  open: [] as BacklogItemSummary[],
  shipped: [] as BacklogItemSummary[],
  shippedRefusal: null as string | null,
}

type TCall = { route: string; input: unknown }

export const calls: TCall[] = []

export const sentTo = (route: string) =>
  calls.filter((call) => call.route === route).map((call) => call.input)

export const resetWorld = () => {
  world.routine = baseRoutine
  world.runs = [runOf()]
  world.open = []
  world.shipped = []
  world.shippedRefusal = null
  calls.length = 0
}

const statesOf = (input: unknown) => (input as { states?: string[] } | null)?.states

const answerOf = ({ route, input }: TCall): unknown => {
  if (route === 'routines.get' || route === 'routines.update') return world.routine
  if (route === 'routines.runs') return { runs: world.runs }
  if (route === 'routines.runNow') return { sessionId: 's-new' }
  if (route === 'models.list') return { providers: [] }
  if (route === 'projects.list') return [{ id: 'p1', name: 'Harbor', additionalRepos: [] }]
  if (route !== 'backlog.list') return {}
  const states = statesOf(input)
  const shipped = states?.length === 1 && states[0] === EBacklogState.Shipped
  const items = states === undefined ? world.open : shipped ? world.shipped : []
  return { items, total: items.length }
}

const refusalOf = (message: string) =>
  Response.json(
    { error: { message, code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404 } } },
    { status: 404 },
  )

const fetchFn: typeof fetch = Object.assign(
  async (target: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(target))
    const route = url.pathname.split('/').at(-1) ?? ''
    const input = url.searchParams.has('input')
      ? JSON.parse(url.searchParams.get('input') ?? '{}')
      : init?.body
        ? unwrappedBodyOf(JSON.parse(String(init.body)))
        : null
    calls.push({ route, input })
    if (world.shippedRefusal !== null && statesOf(input)?.[0] === EBacklogState.Shipped) {
      return refusalOf(world.shippedRefusal)
    }
    return Response.json({ result: { data: answerOf({ route, input }) } })
  },
  { preconnect: () => undefined },
)

export const api = createApiClient({ baseUrl: 'https://test.example', fetchFn })
