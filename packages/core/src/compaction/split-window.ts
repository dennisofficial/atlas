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
  seq: number
  kind: ESplitKind
  arrived: string
  lastRequest: string
  before: string
  percent: number
  facts: SplitFacts
  toolOnly: boolean
}

const joinLabel = (held: string, label: string): string =>
  held === '' ? label : `${held}; ${label}`

const joinText = (held: string, text: string): string => (held === '' ? text : `${held}\n${text}`)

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
  let lastReplySeq = 0
  let work: SplitWork = NO_WORK
  let tasks: TaskList | undefined
  let replied = false
  let answered = false
  const staged: Staged[] = []
  let open: Staged | undefined

  const stage = (item: Staged): void => {
    let at = staged.length
    while (at > 0 && (staged[at - 1]?.seq ?? 0) > item.seq) at -= 1
    staged.splice(at, 0, item)
    if (item.toolOnly) return
    open = item
    work = NO_WORK
    replied = false
  }

  const stageOf = (args: {
    event: RecordEvent
    kind: ESplitKind
    arrived: string
    percent: number
    toolOnly?: boolean
  }): Staged => ({
    seq: args.event.seq,
    kind: args.kind,
    arrived: args.arrived,
    lastRequest,
    before,
    percent: args.percent,
    facts: factsOf({
      work,
      gapMinutes: gapMinutesOf({ at: args.event.at, lastReplyAt }),
      tasks,
    }),
    toolOnly: args.toolOnly === true,
  })

  const absorb = (label: string): void => {
    if (open === undefined) return
    open.kind = open.kind === ESplitKind.Step ? ESplitKind.Notice : open.kind
    open.arrived = joinLabel(open.arrived, label)
  }

  const notice = (args: { event: RecordEvent; percent: number; label: string }): void => {
    const absorbing =
      !replied &&
      open !== undefined &&
      open.kind !== ESplitKind.Message &&
      open.seq < args.event.seq
    if (!absorbing) {
      stage(
        stageOf({
          event: args.event,
          kind: ESplitKind.Notice,
          arrived: args.label,
          percent: args.percent,
        }),
      )
      return
    }
    absorb(args.label)
  }

  const wokenBy = (): string => {
    const waking = staged.filter(
      (point) => point.seq > lastReplySeq && point.kind === ESplitKind.Notice,
    )
    for (const point of waking) staged.splice(staged.indexOf(point), 1)
    open = [...staged].reverse().find((point) => !point.toolOnly)
    return waking.map((point) => point.arrived).join('; ')
  }

  const message = (args: { event: RecordEvent; text: string; percent: number }): void => {
    const replaced = open?.kind === ESplitKind.Turn && !answered ? open : undefined
    if (replaced !== undefined) staged.splice(staged.indexOf(replaced), 1)
    const merged = replaced === undefined ? open : undefined
    if (merged?.kind === ESplitKind.Message && !answered) {
      merged.arrived = joinText(merged.arrived, args.text)
      lastRequest = merged.arrived
      return
    }
    stage(
      stageOf({
        event: args.event,
        kind: ESplitKind.Message,
        arrived: args.text,
        percent: args.percent,
      }),
    )
    answered = false
    lastRequest = args.text
  }

  const turnStart = (args: { event: RecordEvent; percent: number }): void => {
    if (open?.kind === ESplitKind.Turn && !answered) return
    if (before === '' || !answered) return
    const wake = wokenBy()
    stage(
      stageOf({
        event: args.event,
        kind: ESplitKind.Turn,
        arrived: wake,
        percent: args.percent,
      }),
    )
    answered = false
  }

  const step = (args: { event: RecordEvent; percent: number }): void => {
    stage(
      stageOf({
        event: args.event,
        kind: ESplitKind.Step,
        arrived: '',
        percent: args.percent,
        toolOnly: args.event.type === 'tool-called',
      }),
    )
  }

  const reply = (args: { event: RecordEvent; percent: number }): void => {
    if (args.event.type !== 'assistant-said') return
    const text = assistantReplyOf(args.event)
    if (text === '') return
    const continued = replied
    if (continued) {
      stage(
        stageOf({ event: args.event, kind: ESplitKind.Step, arrived: '', percent: args.percent }),
      )
    }
    replied = true
    answered = true
    before = text
    lastReplyAt = args.event.at
    lastReplySeq = args.event.seq
  }

  for (const event of window) {
    const percent = weight === 0 ? 0 : Math.round((100 * running) / weight)
    if (isOperatorMessage(event) && event.type === 'user-said') {
      message({ event, text: event.text, percent })
    } else if (event.type === 'turn-started') {
      turnStart({ event, percent })
    } else if (NOTICE_TYPES.has(event.type)) {
      notice({ event, percent, label: noticeLabelOf(event) })
    } else if (isTeammateMessage(event) && event.type === 'user-said') {
      notice({ event, percent, label: `a teammate sent: ${event.text}` })
    } else if (event.type === 'tool-called') {
      step({ event, percent })
    } else if (event.type === 'assistant-said') {
      reply({ event, percent })
    }
    work = plusWork(work, workOf(event))
    tasks = taskListOf(event) ?? tasks
    running += eventWeightOf(event)
  }

  const points = staged.map((point) => ({
    label: 0,
    seq: point.seq,
    kind: point.kind,
    percent: point.percent,
    lastRequest: point.lastRequest,
    before: point.before,
    arrived: point.arrived,
    next: nextReplyOf({ window, seq: point.seq }),
    facts: point.facts,
    ...(point.toolOnly ? { toolOnly: true } : {}),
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
