import {
  type AgentModel,
  EAgentStatus,
  recordsLifecycle,
  type Event,
  type EventOfType,
  type FilesChanged,
} from '@dltech/atlas-core'

import {
  ECallState,
  formatElapsed,
  inputOf,
  outputOf,
  str,
  type ToolCall,
} from '@dltech/atlas-tool-view'

import { coveredMsOf, spawnSpansOf, workIntervalsOf, type WorkSpan } from './spawn-work'

export const SPAWN_TOOL = 'agent_spawn'
const FAILED_FALLBACK = 'The sub-agent failed'

export type SpawnItem = {
  id: string
  agentId: string
  agentType: string
  intent: string
  status: EAgentStatus
  brief?: string
  group?: string
  at?: string | undefined
  endedAt?: string
  files?: FilesChanged
  result?: string
  errorText?: string
  model?: AgentModel
  spans?: readonly WorkSpan[]
}

type History = {
  firstSpawn: Map<string, EventOfType<'agent-spawned'>>
  lastEnded: Map<string, EventOfType<'agent-ended'>>
  lastReported: Map<string, EventOfType<'agent-reported'>>
  lastRestartSeq: Map<string, number>
  files: Map<string, FilesChanged>
  models: Map<string, AgentModel>
  spans: Map<string, WorkSpan[]>
}

type AgentEvent = Extract<
  Event,
  {
    type:
      | 'agent-spawned'
      | 'agent-restarted'
      | 'agent-ended'
      | 'agent-reported'
      | 'agent-files-changed'
      | 'agent-model-set'
  }
>

const isAgentEvent = (event: Event): event is AgentEvent =>
  event.type === 'agent-spawned' ||
  event.type === 'agent-restarted' ||
  event.type === 'agent-ended' ||
  event.type === 'agent-files-changed' ||
  event.type === 'agent-model-set' ||
  event.type === 'agent-reported'

function historyOf(events: readonly AgentEvent[]): History {
  const history: History = {
    firstSpawn: new Map(),
    lastEnded: new Map(),
    lastReported: new Map(),
    lastRestartSeq: new Map(),
    files: new Map(),
    models: new Map(),
    spans: new Map(),
  }
  for (const event of events) {
    if (!recordsLifecycle(event)) continue
    if (event.type === 'agent-spawned' && !history.firstSpawn.has(event.agentId)) {
      history.firstSpawn.set(event.agentId, event)
      history.spans.set(event.agentId, [{ startedAt: event.at }])
    }
    trackSpan({ spans: history.spans, event })
    if (event.type === 'agent-model-set') history.models.set(event.agentId, event.model)
    if (event.type === 'agent-files-changed') history.files.set(event.agentId, event.filesChanged)
    if (event.type === 'agent-ended') {
      history.lastEnded.set(event.agentId, event)
      if (event.filesChanged !== undefined) history.files.set(event.agentId, event.filesChanged)
    }
    if (event.type === 'agent-reported') history.lastReported.set(event.agentId, event)
    if (event.type === 'agent-restarted') history.lastRestartSeq.set(event.agentId, event.seq)
  }
  return history
}

function trackSpan(args: { spans: Map<string, WorkSpan[]>; event: AgentEvent }): void {
  const { event } = args
  if (event.type !== 'agent-ended' && event.type !== 'agent-restarted') return
  const spans = args.spans.get(event.agentId)
  const last = spans?.at(-1)
  if (spans === undefined || last === undefined) return
  const open = last.endedAt === undefined
  if (event.type === 'agent-ended' && open) spans[spans.length - 1] = { ...last, endedAt: event.at }
  if (event.type === 'agent-restarted' && !open) spans.push({ startedAt: event.at })
}

const proseOf = (prose: string | undefined): string | undefined =>
  prose === undefined || prose.trim() === '' ? undefined : prose

function currentEnding(args: {
  history: History
  agentId: string
}): EventOfType<'agent-ended'> | undefined {
  const ended = args.history.lastEnded.get(args.agentId)
  if (ended === undefined) return undefined
  const restartedAt = args.history.lastRestartSeq.get(args.agentId) ?? -1
  return restartedAt > ended.seq ? undefined : ended
}

function spawnItemOf(args: { spawn: EventOfType<'agent-spawned'>; history: History }): SpawnItem {
  const { spawn, history } = args
  const ended = currentEnding({ history, agentId: spawn.agentId })
  const files = ended === undefined ? history.files.get(spawn.agentId) : ended.filesChanged
  const status = ended?.status ?? EAgentStatus.Running
  const model = history.models.get(spawn.agentId) ?? spawn.model
  const failed = status === EAgentStatus.Failed
  const reported = proseOf(history.lastReported.get(spawn.agentId)?.prose)
  const result = ended === undefined ? reported : (proseOf(ended.prose) ?? reported)
  const errorText = failed
    ? (ended?.failureCause ?? proseOf(ended?.prose) ?? FAILED_FALLBACK)
    : undefined
  const spans = history.spans.get(spawn.agentId)
  return {
    id: spawn.id,
    agentId: spawn.agentId,
    agentType: spawn.agentType,
    intent: spawn.intent,
    status,
    at: spawn.at,
    ...(spawn.group === undefined ? {} : { group: spawn.group }),
    ...(model === undefined ? {} : { model }),
    ...(ended === undefined ? {} : { endedAt: ended.at }),
    ...(files === undefined ? {} : { files }),
    ...(result === undefined || failed ? {} : { result }),
    ...(errorText === undefined ? {} : { errorText }),
    ...(spans === undefined ? {} : { spans: [...spans] }),
  }
}

const lifecycleKeyOf = (event: Event): string => `${event.type}:${String(event.id)}`

const mergedLifecycleOf = (args: {
  events: readonly Event[]
  lifecycle: readonly Event[]
}): AgentEvent[] => {
  const seen = new Set<string>()
  const merged: AgentEvent[] = []
  for (const source of [args.events, args.lifecycle]) {
    for (const event of source) {
      if (!isAgentEvent(event)) continue
      const key = lifecycleKeyOf(event)
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(event)
    }
  }
  return merged.sort((left, right) => left.seq - right.seq)
}

export function spawnItemsOf(args: {
  events: readonly Event[]
  lifecycle?: readonly Event[] | undefined
}): SpawnItem[] {
  const history = historyOf(
    mergedLifecycleOf({ events: args.events, lifecycle: args.lifecycle ?? [] }),
  )
  return args.events.flatMap((event) =>
    event.type === 'agent-spawned' && history.firstSpawn.get(event.agentId) === event
      ? [spawnItemOf({ spawn: event, history })]
      : [],
  )
}

function poolMatchOf(args: {
  call: ToolCall
  pool: ReadonlyMap<string, SpawnItem>
}): SpawnItem | undefined {
  const agentId = str(outputOf(args.call).agentId)
  if (agentId !== undefined) return args.pool.get(agentId)
  if (args.call.state !== ECallState.Pending) return undefined
  const input = inputOf(args.call)
  return [...args.pool.values()].find(
    (spawn) => spawn.agentType === str(input.agentType) && spawn.intent === str(input.intent),
  )
}

export function claimSpawn(args: {
  call: ToolCall
  pool: Map<string, SpawnItem>
}): SpawnItem | undefined {
  if (args.call.name !== SPAWN_TOOL) return undefined
  const match = poolMatchOf(args)
  if (match === undefined) return undefined
  args.pool.delete(match.agentId)
  const brief = str(inputOf(args.call).brief)
  return brief === undefined ? match : { ...match, brief }
}

const timeOf = (at: string | undefined): number => {
  const time = at === undefined ? Number.NaN : Date.parse(at)
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
}

export function withInserted<TItem extends { at?: string | undefined }>(args: {
  items: readonly TItem[]
  inserted: readonly TItem[]
}): TItem[] {
  if (args.inserted.length === 0) return [...args.items]
  const extras = args.inserted
    .map((item) => ({ item, time: timeOf(item.at) }))
    .sort((left, right) => left.time - right.time)
  const merged: TItem[] = []
  let next = 0
  for (const original of args.items) {
    const time = timeOf(original.at)
    let extra = extras[next]
    while (extra !== undefined && extra.time < time) {
      merged.push(extra.item)
      next += 1
      extra = extras[next]
    }
    merged.push(original)
  }
  for (const extra of extras.slice(next)) merged.push(extra.item)
  return merged
}

export function spanMsOf(args: {
  startedAt: string | undefined
  endedAt: string | undefined
  now: number
  running: boolean
}): number {
  const start = args.startedAt === undefined ? Number.NaN : Date.parse(args.startedAt)
  if (Number.isNaN(start)) return 0
  const end = args.running ? args.now : Date.parse(args.endedAt ?? '')
  if (Number.isNaN(end)) return 0
  return Math.max(0, end - start)
}

export const spawnRunning = (item: SpawnItem): boolean => item.status === EAgentStatus.Running

export const spawnWorkIntervalsOf = (args: { item: SpawnItem; now: number }) =>
  workIntervalsOf({
    spans: spawnSpansOf(args.item),
    now: args.now,
    running: spawnRunning(args.item),
  })

export const spawnElapsedOf = (args: { item: SpawnItem; now: number }): string =>
  formatElapsed(coveredMsOf(spawnWorkIntervalsOf(args)))

export const spawnTitleOf = (args: { item: SpawnItem }): string =>
  `${args.item.agentType} (${args.item.intent})`
