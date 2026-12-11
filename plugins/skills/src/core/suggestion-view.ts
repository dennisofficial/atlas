import {
  EContextSlot,
  EMPTY_PENDING,
  EMessageOrigin,
  EPluginViewEvents,
  isMessageInputKind,
  pendingMessagesOf,
  stepPending,
  type EventId,
  type PendingInputsState,
  type PluginViewFold,
  type RecordEvent,
} from '@dltech/atlas-core'

import { clipped } from './clipped'
import {
  SKILL_SUGGEST_AGENT_CHARS,
  SKILL_SUGGEST_OPERATOR_CHARS,
  SKILL_SUGGEST_TURNS,
  SKILL_SUGGESTION_SLOT,
  isOperatorSaid,
  loadedNameOf,
  replyTextOf,
  skillSuggestionTriggerOf,
  type SkillSuggestionState,
} from './suggestion-context'

export const SKILL_SUGGESTION_VIEW = 'skills.suggestion'

const RECENT_SUGGESTIONS = 16

export type SuggestionViewTurn = {
  operator: string
  agent: string | null
  trigger: string | null
}

export type RecordedSuggestion = { id: EventId; seq: number; content: string }

export type SuggestionViewState = {
  turns: readonly SuggestionViewTurn[]
  loaded: readonly string[]
  triggers: readonly string[]
  answered: boolean
  suggested: boolean
  pending: PendingInputsState
  recent: readonly RecordedSuggestion[]
}

const INITIAL: SuggestionViewState = {
  turns: [],
  loaded: [],
  triggers: [],
  answered: false,
  suggested: false,
  pending: EMPTY_PENDING,
  recent: [],
}

const withLoaded = (state: SuggestionViewState, event: RecordEvent): SuggestionViewState => {
  const name = loadedNameOf(event)?.trim().toLowerCase()
  if (name === undefined || name === '' || state.loaded.includes(name)) return state
  return { ...state, loaded: [...state.loaded, name] }
}

const withTurn = (
  state: SuggestionViewState,
  event: Extract<RecordEvent, { type: 'user-said' }>,
): SuggestionViewState => {
  const turn: SuggestionViewTurn = {
    operator: clipped({ text: event.text, maximum: SKILL_SUGGEST_OPERATOR_CHARS }),
    agent: null,
    trigger: event.inboxId === undefined ? null : skillSuggestionTriggerOf(event.inboxId),
  }
  return {
    ...state,
    turns: [...state.turns, turn].slice(-SKILL_SUGGEST_TURNS),
    answered: false,
    suggested: false,
  }
}

const withSuggestion = (
  state: SuggestionViewState,
  event: Extract<RecordEvent, { type: 'context-loaded' }>,
): SuggestionViewState => {
  const recorded: RecordedSuggestion = { id: event.id, seq: event.seq, content: event.content }
  const triggered = event.triggeredBy
  return {
    ...state,
    suggested: true,
    triggers:
      triggered === undefined || state.triggers.includes(triggered)
        ? state.triggers
        : [...state.triggers, triggered],
    recent: [...state.recent, recorded].slice(-RECENT_SUGGESTIONS),
  }
}

const withReply = (
  state: SuggestionViewState,
  event: Extract<RecordEvent, { type: 'assistant-said' }>,
): SuggestionViewState => {
  const latest = state.turns.at(-1)
  const text = replyTextOf(event)
  const turns =
    latest === undefined || text === ''
      ? state.turns
      : [
          ...state.turns.slice(0, -1),
          { ...latest, agent: clipped({ text, maximum: SKILL_SUGGEST_AGENT_CHARS }) },
        ]
  return { ...state, turns, answered: true }
}

const clippedPending = (state: PendingInputsState): PendingInputsState => ({
  pending: state.pending.map((entry) =>
    entry.message === undefined
      ? entry
      : {
          ...entry,
          message: {
            ...entry.message,
            text: clipped({ text: entry.message.text, maximum: SKILL_SUGGEST_OPERATOR_CHARS }),
          },
        },
  ),
})

const withPending = (state: SuggestionViewState, event: RecordEvent): SuggestionViewState => {
  if (event.type === 'input-posted' && !isMessageInputKind(event.kind)) return state
  const pending = stepPending(state.pending, event)
  return pending === state.pending ? state : { ...state, pending: clippedPending(pending) }
}

const foldEvent = (state: SuggestionViewState, event: RecordEvent): SuggestionViewState => {
  const next = withLoaded(withPending(state, event), event)
  if (isOperatorSaid(event)) return withTurn(next, event)
  if (event.type === 'context-loaded' && event.slot === SKILL_SUGGESTION_SLOT) {
    return withSuggestion(next, event)
  }
  if (event.type === 'assistant-said') return withReply(next, event)
  return next
}

export const skillSuggestionView: PluginViewFold<SuggestionViewState> = {
  name: SKILL_SUGGESTION_VIEW,
  initial: INITIAL,
  events: EPluginViewEvents.Visible,
  probes: [
    [
      { type: 'user-said', text: 'review this', inboxId: 1 },
      {
        type: 'context-loaded',
        slot: SKILL_SUGGESTION_SLOT,
        key: 'suggestion-1',
        content: 'load the review skill',
        triggeredBy: 'inbox:1',
      },
    ],
    [{ type: 'context-loaded', slot: EContextSlot.Skill, key: 'Review', content: 'skill body' }],
  ],
  fold: foldEvent,
}

const pendingTurnsOf = (state: SuggestionViewState): SuggestionViewTurn[] =>
  pendingMessagesOf(state.pending)
    .filter(
      (entry) =>
        entry.message !== undefined &&
        (entry.message.via ?? EMessageOrigin.Operator) === EMessageOrigin.Operator,
    )
    .map((entry) => ({
      operator: entry.message?.text ?? '',
      agent: null,
      trigger: skillSuggestionTriggerOf(entry.inboxId),
    }))

export const skillSuggestionStateIn = (
  state: SuggestionViewState,
): SkillSuggestionState | undefined => {
  const queued = pendingTurnsOf(state)
  const turns = [...state.turns, ...queued]
  const answered = queued.length > 0 ? false : state.answered
  const suggested = queued.length > 0 ? false : state.suggested
  const latest = turns.at(-1)
  if (latest === undefined || answered || suggested) return undefined
  const trigger = latest.trigger ?? undefined
  if (trigger !== undefined && state.triggers.includes(trigger)) return undefined
  return {
    turns: turns.slice(-SKILL_SUGGEST_TURNS).map((turn) => ({
      operator: clipped({ text: turn.operator, maximum: SKILL_SUGGEST_OPERATOR_CHARS }),
      agent:
        turn.agent === null
          ? undefined
          : clipped({ text: turn.agent, maximum: SKILL_SUGGEST_AGENT_CHARS }),
    })),
    loaded: [...state.loaded],
    trigger,
  }
}

export const recordedSuggestionIn = (args: {
  state: SuggestionViewState
  content: string
}): RecordedSuggestion | undefined =>
  args.state.recent.findLast((each) => each.content === args.content)
