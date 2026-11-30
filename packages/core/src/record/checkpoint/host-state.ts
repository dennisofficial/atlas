import type { RecordEvent } from '../event'
import { isSurviving, isVisible, stepVisibility, type VisibilityState } from '../visibility'
import type { PluginViewFold } from '../views/plugin-view'
import * as f01 from './folds/f01-visibility'
import * as f02 from './folds/f02-loop'
import * as f03 from './folds/f03-book'
import * as f04 from './folds/f04-pending'
import * as f05 from './folds/f05-turn'
import * as f06 from './folds/f06-workspace'
import * as f07 from './folds/f07-resize'
import * as f08 from './folds/f08-repair'
import * as f09 from './folds/f09-meter'
import * as f10 from './folds/f10-crew'
import * as f11 from './folds/f11-commands'
import * as f12 from './folds/f12-intake'
import * as f13 from './folds/f13-marks'
import * as f14 from './folds/f14-waits'
import * as f15 from './folds/f15-posted-at'
import * as f16 from './folds/f16-facts'
import * as f17 from './folds/f17-plugin-views'
import type { StepInput } from './types'

export const HOST_FOLD_VERSION = 4

const NO_VIEWS: readonly PluginViewFold[] = []

export type HostState = {
  version: number
  threadId: string | undefined
  atSeq: number
  eventsFolded: number
  visibility: VisibilityState
  loop: f02.LoopFold
  book: f03.BookState
  pending: ReturnType<typeof f04.step>
  turn: f05.TurnFold
  workspace: f06.WorkspaceFold
  resize: f07.ResizeFold
  repair: f08.RepairFold
  meter: ReturnType<typeof f09.step>
  crew: f10.CrewFold
  commands: f11.CommandsFold
  intake: f12.IntakeFold
  marks: f13.MarksFold
  waits: f14.WaitsFold
  postedAt: f15.PostedAtFold
  facts: ReturnType<typeof f16.step>
  pluginViews: f17.PluginViewsFold
}

export const initialHostState: HostState = {
  version: HOST_FOLD_VERSION,
  threadId: undefined,
  atSeq: 0,
  eventsFolded: 0,
  visibility: f01.initial,
  loop: f02.initial,
  book: f03.initial,
  pending: f04.initial,
  turn: f05.initial,
  workspace: f06.initial,
  resize: f07.initial,
  repair: f08.initial,
  meter: f09.initial,
  crew: f10.initial,
  commands: f11.initial,
  intake: f12.initial,
  marks: f13.initial,
  waits: f14.initial,
  postedAt: f15.initial,
  facts: f16.initial,
  pluginViews: f17.initial,
}

const stepWith = (args: {
  state: HostState
  input: StepInput
  views: readonly PluginViewFold[]
}): HostState => {
  const { state, input } = args
  const { event } = input
  const threadId = state.threadId ?? event.threadId
  const loop = f02.step(state.loop, input)
  return {
    version: state.version,
    threadId,
    atSeq: event.seq,
    eventsFolded: state.eventsFolded + 1,
    visibility: f01.step(state.visibility, input),
    loop,
    book: f03.step({
      state: state.book,
      input,
      stillPending: (callId) => loop.state.pending.some((call) => call.callId === callId),
    }),
    pending: f04.step(state.pending, input),
    turn: f05.step(state.turn, input),
    workspace: f06.step(state.workspace, input),
    resize: f07.step(state.resize, input),
    repair: f08.step({ fold: state.repair, input, main: threadId }),
    meter: f09.step(state.meter, input),
    crew: f10.step(state.crew, input),
    commands: f11.step(state.commands, input),
    intake: f12.step(state.intake, input),
    marks: f13.step(state.marks, input),
    waits: input.visible ? f14.stepWaits(state.waits, event) : state.waits,
    postedAt: f15.step(state.postedAt, input),
    facts: f16.step(state.facts, input),
    pluginViews: f17.step({ bag: state.pluginViews, views: args.views, input }),
  }
}

const startVisibleOf = (args: {
  visibility: VisibilityState
  startSeqs: ReadonlyMap<string, number>
  turnId: string
}): boolean => {
  const seq = args.startSeqs.get(args.turnId)
  return seq === undefined || isVisible(args.visibility, { seq, type: 'turn-started' })
}

const visibleOf = (args: {
  visibility: VisibilityState
  event: RecordEvent
  startSeqs: ReadonlyMap<string, number>
}): boolean => {
  const { visibility, event } = args
  if (!isVisible(visibility, event)) return false
  if (event.type !== 'turn-ended') return true
  return startVisibleOf({ visibility, startSeqs: args.startSeqs, turnId: event.turnId })
}

export const stepHostStateWith = (args: {
  state: HostState
  event: RecordEvent
  views: readonly PluginViewFold[]
}): HostState => {
  const { state, event } = args
  const visibility = stepVisibility(state.visibility, event)
  const startSeqs = new Map(state.turn.open.map((turn) => [turn.turnId, turn.seq] as const))
  const visible = visibleOf({ visibility, event, startSeqs })
  return stepWith({
    state,
    input: { event, visible, surviving: isSurviving(visibility, event) },
    views: args.views,
  })
}

export const stepHostState = (state: HostState, event: RecordEvent): HostState =>
  stepHostStateWith({ state, event, views: NO_VIEWS })

export type FoldFrame = {
  visibility: VisibilityState
  startSeqs: ReadonlyMap<string, number>
}

export const foldFrameOf = (args: {
  state: HostState
  events: readonly RecordEvent[]
}): FoldFrame => {
  const startSeqs = new Map(args.state.turn.open.map((turn) => [turn.turnId, turn.seq] as const))
  for (const event of args.events) {
    if (event.type === 'turn-started') startSeqs.set(event.turnId, event.seq)
  }
  return { visibility: args.events.reduce(stepVisibility, args.state.visibility), startSeqs }
}

export const foldHostState = (args: {
  state: HostState
  events: readonly RecordEvent[]
  frame?: FoldFrame | undefined
  views?: readonly PluginViewFold[] | undefined
}): HostState => {
  const views = args.views ?? NO_VIEWS
  const { visibility, startSeqs } = args.frame ?? foldFrameOf(args)
  return args.events.reduce(
    (state, event) =>
      stepWith({
        state,
        input: {
          event,
          visible: visibleOf({ visibility, event, startSeqs }),
          surviving: isSurviving(visibility, event),
        },
        views,
      }),
    args.state,
  )
}

export const foldVersionOf = (args: { views: readonly PluginViewFold[] }): string => {
  const views = args.views
    .map((view) => `${view.name}@${view.version ?? 1}`)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
  return [`${HOST_FOLD_VERSION}`, ...views].join(':')
}
