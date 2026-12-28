import { ELane } from '../context/envelope'
import {
  factsOf,
  gapMinutesOf,
  NO_WORK,
  plusWork,
  taskListOf,
  workOf,
  type SplitFacts,
  type SplitWork,
  type TaskList,
} from './split-facts'
import { EMessageOrigin, saidBy } from '../events/body'
import type { RecordEvent } from '../record/event'

export enum ESplitKind {
  Message = 'message',
  Turn = 'turn',
  Notice = 'notice',
  Step = 'step',
}

export const SPLIT_BAND_LOW_PERCENT = 30

export const SPLIT_BAND_HIGH_PERCENT = 70

export const NOTICE_TYPES: ReadonlySet<RecordEvent['type']> = new Set<RecordEvent['type']>([
  'agent-ended',
  'agent-reported',
  'background-shell-ended',
  'pr-event',
  'run-event',
])

export type { SplitFacts }

export type SplitPoint = {
  label: number
  seq: number
  kind: ESplitKind
  percent: number
  lastRequest: string
  before: string
  arrived: string
  next: string
  facts?: SplitFacts | undefined
  toolOnly?: boolean | undefined
}

export type SplitWindow = {
  floor: number
  fromSeq: number
  throughSeq: number
  weight: number
  points: readonly SplitPoint[]
}

export type MaybeOperator = {
  type: string
  via?: string | undefined
  sender?: { session: string } | undefined
  lane?: string | undefined
}

export function isOperatorMessage(event: MaybeOperator): boolean {
  if (event.type !== 'user-said') return false
  const origin = event.via ?? EMessageOrigin.Operator
  return (
    origin === EMessageOrigin.Operator &&
    event.sender === undefined &&
    (event.lane === undefined || event.lane === ELane.Operator)
  )
}

export const assistantReplyOf = (event: {
  parts: readonly { type: string; text?: string }[]
}): string =>
  event.parts
    .flatMap((part) => (part.type === 'text' && part.text !== undefined ? [part.text] : []))
    .join('')
    .trim()

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

const described = (value: unknown): string => {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return ''
  }
}

export function eventTextOf(event: RecordEvent): string {
  switch (event.type) {
    case 'user-said':
      return str(event.text)
    case 'assistant-said':
      return assistantReplyOf(event)
    case 'tool-called':
      return `${str(event.name)} ${described(event.input)}`
    case 'tool-result':
      return `${str(event.name)} ${event.error?.message ?? described(event.modelText ?? event.output)}`
    case 'tool-denied':
      return `${str(event.name)} ${str(event.reason)}`
    case 'agent-ended':
      return `${str(event.agentType)} ${str(event.intent)} ${str(event.prose)}`
    case 'agent-reported':
      return `${str(event.agentId)} ${str(event.prose)}`
    case 'background-shell-ended':
      return `${str(event.command)} ${str(event.output)}`
    case 'background-shell-matched':
      return `${str(event.command)} ${str(event.pattern)} ${str(event.lines)}`
    case 'background-shell-awaiting-input':
      return `${str(event.command)} ${str(event.output)}`
    case 'service-ended':
      return `${str(event.command)} ${str(event.tail)}`
    case 'history-summarised':
      return str(event.summary)
    case 'nudge':
      return str(event.text)
    case 'context-loaded':
      return str(event.content)
    case 'pr-event':
    case 'run-event':
      return described(event)
    default:
      return ''
  }
}

const ZERO_WEIGHT: ReadonlySet<RecordEvent['type']> = new Set<RecordEvent['type']>([
  'turn-started',
  'turn-ended',
  'rotated',
  'history-summarised',
  'nudge',
])

export function eventWeightOf(event: RecordEvent): number {
  if (ZERO_WEIGHT.has(event.type)) return 0
  const length = eventTextOf(event).length
  if (event.type === 'assistant-said' || event.type === 'user-said') return length
  return Math.max(0, length - 400)
}

export function splitFloorOf(events: readonly RecordEvent[]): number {
  const rotated = events.findLast((event) => event.type === 'rotated')?.seq ?? 0
  const summarised = events.reduce(
    (highest, event) =>
      event.type === 'history-summarised' ? Math.max(highest, event.throughSeq) : highest,
    0,
  )
  return Math.max(rotated, summarised)
}

const noticeLabelOf = (event: RecordEvent): string => {
  switch (event.type) {
    case 'agent-ended':
      return `a sub-agent finished: ${event.prose}`
    case 'agent-reported':
      return `a sub-agent or teammate reported: ${event.prose}`
    case 'background-shell-ended':
      return `a background command ended: ${event.output}`
    case 'pr-event':
      return `a pull request updated: ${described(event)}`
    case 'run-event':
      return `a CI run finished: ${described(event)}`
    default:
      return ''
  }
}

const isTeammateMessage = (event: RecordEvent): boolean =>
  event.type === 'user-said' && saidBy(event) !== EMessageOrigin.Operator

type Staged = {
  event: RecordEvent
  kind: ESplitKind
  arrived: string
  lastRequest: string
  before: string
  percent: number
  facts: SplitFacts
}

export function splitWindowOf(events: readonly RecordEvent[]): SplitWindow {
  const floor = splitFloorOf(events)
  const window = events.filter((event) => event.seq > floor)
  const last = window.at(-1)
  const weight = window.reduce((total, event) => total + eventWeightOf(event), 0)
  if (last === undefined) {
    return { floor, fromSeq: floor + 1, throughSeq: floor, weight: 0, points: [] }
  }

  let running = 0
  let lastRequest = ''
  let before = ''
  let lastReplyAt: string | undefined
  let replies = 0
  let work: SplitWork = NO_WORK
  let tasks: TaskList | undefined
  const staged: Staged[] = []
  const reset = (): void => {
    work = NO_WORK
  }

  for (const event of window) {
    const percent = weight === 0 ? 0 : Math.round((100 * running) / weight)
    const push = (kind: ESplitKind, arrived: string): void => {
      const toolOnly = kind === ESplitKind.Step && event.type === 'tool-called'
      staged.push({
        event,
        kind,
        arrived,
        lastRequest,
        before,
        percent,
        facts: factsOf({
          work,
          gapMinutes: gapMinutesOf({ at: event.at, lastReplyAt }),
          tasks,
        }),
      })
      if (!toolOnly) reset()
    }
    if (isOperatorMessage(event) && event.type === 'user-said') {
      push(ESplitKind.Message, event.text)
      lastRequest = event.text
    } else if (event.type === 'turn-started') {
      push(ESplitKind.Turn, '')
    } else if (NOTICE_TYPES.has(event.type)) {
      push(ESplitKind.Notice, noticeLabelOf(event))
    } else if (isTeammateMessage(event) && event.type === 'user-said') {
      push(ESplitKind.Notice, `a teammate sent: ${event.text}`)
    } else if (event.type === 'tool-called') {
      push(ESplitKind.Step, '')
    }
    work = plusWork(work, workOf(event))
    tasks = taskListOf(event) ?? tasks
    const reply = event.type === 'assistant-said' ? assistantReplyOf(event) : ''
    if (reply !== '') {
      if (replies > 0) push(ESplitKind.Step, '')
      replies += 1
      before = reply
      lastReplyAt = event.at
    }
    running += eventWeightOf(event)
  }

  const points = staged.map((point) => ({
    label: 0,
    seq: point.event.seq,
    kind: point.kind,
    percent: point.percent,
    lastRequest: point.lastRequest,
    before: point.before,
    arrived: point.arrived,
    next: nextReplyOf({ window, seq: point.event.seq }),
    facts: point.facts,
    ...(point.kind === ESplitKind.Step && point.event.type === 'tool-called'
      ? { toolOnly: true }
      : {}),
  }))

  return {
    floor,
    fromSeq: window.find((event) => event.type !== 'history-summarised')?.seq ?? last.seq + 1,
    throughSeq: last.seq,
    weight,
    points: labelledOf(points),
  }
}

const labelledOf = (points: readonly SplitPoint[]): readonly SplitPoint[] => {
  let label = 0
  return points.map((point) => {
    if (point.toolOnly === true) return point
    label += 1
    return { ...point, label }
  })
}

function nextReplyOf(args: { window: readonly RecordEvent[]; seq: number }): string {
  const next = args.window.find((event) => event.seq > args.seq && event.type === 'assistant-said')
  return next === undefined || next.type !== 'assistant-said' ? '' : assistantReplyOf(next)
}

export function bandPointsOf(points: readonly SplitPoint[]): readonly SplitPoint[] {
  return points.filter(
    (point) => point.percent >= SPLIT_BAND_LOW_PERCENT && point.percent <= SPLIT_BAND_HIGH_PERCENT,
  )
}
