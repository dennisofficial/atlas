import { ELane } from '../context/envelope'
import { EMessageOrigin, saidBy } from '../events/body'
import type { RecordEvent } from '../record/event'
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
import { assistantReplyOf, described } from './split-text'

export enum ESplitKind {
  Message = 'message',
  Turn = 'turn',
  Notice = 'notice',
  Step = 'step',
}

export const NOTICE_TYPES: ReadonlySet<RecordEvent['type']> = new Set<RecordEvent['type']>([
  'agent-ended',
  'agent-reported',
  'background-shell-ended',
  'pr-event',
  'run-event',
])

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

const isTeammateMessage = (event: RecordEvent): boolean =>
  event.type === 'user-said' && saidBy(event) !== EMessageOrigin.Operator

export type Staged = {
  seq: number
  kind: ESplitKind
  arrived: string
  lastRequest: string
  before: string
  percent: number
  facts: SplitFacts
  toolOnly: boolean
}

export type Moments = {
  points: readonly Staged[]
  open: Staged | undefined
  work: SplitWork
  tasks: TaskList | undefined
  replied: boolean
  answered: boolean
  agentWorked: boolean
  lastRequest: string
  before: string
  lastReplyAt: string | undefined
  lastReplySeq: number
}

export type MomentInput = { event: RecordEvent; percent: number }

export const EMPTY_MOMENTS: Moments = {
  points: [],
  open: undefined,
  work: NO_WORK,
  tasks: undefined,
  replied: false,
  answered: false,
  agentWorked: false,
  lastRequest: '',
  before: '',
  lastReplyAt: undefined,
  lastReplySeq: 0,
}

const joinLabel = (held: string, label: string): string =>
  held === '' ? label : `${held}; ${label}`

const joinText = (held: string, text: string): string => (held === '' ? text : `${held}\n${text}`)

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

const replacePoint = (state: Moments, from: Staged, to: Staged): Moments => ({
  ...state,
  points: state.points.map((held) => (held === from ? to : held)),
  open: state.open === from ? to : state.open,
})

const stage = (state: Moments, point: Staged): Moments => {
  const at = state.points.findIndex((held) => held.seq > point.seq)
  const points =
    at === -1
      ? [...state.points, point]
      : [...state.points.slice(0, at), point, ...state.points.slice(at)]
  if (point.toolOnly) return { ...state, points }
  return { ...state, points, open: point, work: NO_WORK, replied: false, agentWorked: false }
}

const drop = (state: Moments, point: Staged): Moments => {
  const points = state.points.filter((held) => held !== point)
  return { ...state, points, open: state.open === point ? undefined : state.open }
}

const pointOf = (
  state: Moments,
  args: {
    event: RecordEvent
    kind: ESplitKind
    arrived: string
    percent: number
    toolOnly?: boolean | undefined
  },
): Staged => ({
  seq: args.event.seq,
  kind: args.kind,
  arrived: args.arrived,
  lastRequest: state.lastRequest,
  before: state.before,
  percent: args.percent,
  facts: factsOf({
    work: state.work,
    gapMinutes: gapMinutesOf({ at: args.event.at, lastReplyAt: state.lastReplyAt }),
    tasks: state.tasks,
  }),
  toolOnly: args.toolOnly === true,
})

const message = (state: Moments, input: MomentInput & { text: string }): Moments => {
  const replaced = state.open?.kind === ESplitKind.Turn && !state.answered ? state.open : undefined
  const without = replaced === undefined ? state : drop(state, replaced)
  const merged = without.open
  if (merged?.kind === ESplitKind.Message && !state.answered && !state.agentWorked) {
    const arrived = joinText(merged.arrived, input.text)
    const updated = replacePoint({ ...without, lastRequest: arrived }, merged, {
      ...merged,
      arrived,
    })
    return updated
  }
  const staged = stage(
    without,
    pointOf(without, {
      event: input.event,
      kind: ESplitKind.Message,
      arrived: input.text,
      percent: input.percent,
    }),
  )
  return { ...staged, answered: false, lastRequest: input.text }
}

const turnStart = (state: Moments, input: MomentInput): Moments => {
  if (state.open?.kind === ESplitKind.Turn && !state.answered) return state
  if (state.before === '' || !state.answered) return state
  const waking = state.points.filter(
    (point) => point.seq > state.lastReplySeq && point.kind === ESplitKind.Notice,
  )
  const withoutWake = {
    ...state,
    points: state.points.filter((point) => !waking.includes(point)),
  }
  const open = [...withoutWake.points].reverse().find((point) => !point.toolOnly)
  const staged = stage(
    { ...withoutWake, open },
    pointOf(withoutWake, {
      event: input.event,
      kind: ESplitKind.Turn,
      arrived: waking.map((point) => point.arrived).join('; '),
      percent: input.percent,
    }),
  )
  return { ...staged, answered: false }
}

const notice = (state: Moments, input: MomentInput & { label: string }): Moments => {
  const open = state.open
  const absorbing =
    open !== undefined &&
    open.kind !== ESplitKind.Message &&
    open.seq < input.event.seq &&
    (open.kind === ESplitKind.Turn ? !state.agentWorked : !state.replied)
  if (!absorbing || open === undefined) {
    return stage(
      state,
      pointOf(state, {
        event: input.event,
        kind: ESplitKind.Notice,
        arrived: input.label,
        percent: input.percent,
      }),
    )
  }
  const absorbed = {
    ...open,
    kind: open.kind === ESplitKind.Step ? ESplitKind.Notice : open.kind,
    arrived: joinLabel(open.arrived, input.label),
  }
  return replacePoint(state, open, absorbed)
}

const step = (state: Moments, input: MomentInput): Moments =>
  stage(
    state,
    pointOf(state, {
      event: input.event,
      kind: ESplitKind.Step,
      arrived: '',
      percent: input.percent,
      toolOnly: input.event.type === 'tool-called',
    }),
  )

const reply = (state: Moments, input: MomentInput): Moments => {
  if (input.event.type !== 'assistant-said') return state
  const text = assistantReplyOf(input.event)
  if (text === '') return state
  const withPoint = state.replied
    ? stage(
        state,
        pointOf(state, {
          event: input.event,
          kind: ESplitKind.Step,
          arrived: '',
          percent: input.percent,
        }),
      )
    : state
  return {
    ...withPoint,
    replied: true,
    answered: true,
    before: text,
    lastReplyAt: input.event.at,
    lastReplySeq: input.event.seq,
  }
}

const isAgentWork = (event: RecordEvent): boolean =>
  event.type === 'tool-called' || event.type === 'assistant-said'

export function stepMoments(state: Moments, input: MomentInput): Moments {
  const { event } = input
  const handled = ((): Moments => {
    if (isOperatorMessage(event) && event.type === 'user-said') {
      return message(state, { ...input, text: event.text })
    }
    if (event.type === 'turn-started') return turnStart(state, input)
    if (NOTICE_TYPES.has(event.type))
      return notice(state, { ...input, label: noticeLabelOf(event) })
    if (isTeammateMessage(event) && event.type === 'user-said') {
      return notice(state, { ...input, label: `a teammate sent: ${event.text}` })
    }
    if (event.type === 'tool-called') return step(state, input)
    if (event.type === 'assistant-said') return reply(state, input)
    return state
  })()
  return {
    ...handled,
    work: plusWork(handled.work, workOf(event)),
    tasks: taskListOf(event) ?? handled.tasks,
    agentWorked: handled.agentWorked || isAgentWork(event),
  }
}
