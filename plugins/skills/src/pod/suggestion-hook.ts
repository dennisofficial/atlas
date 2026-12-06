import type { RegisteredHook } from '@dltech/atlas-agent'
import {
  contextBlock,
  EModelPurpose,
  EStage,
  type Assembled,
  type BeforeStep,
  type EventDraft,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import {
  SKILL_SUGGEST_DEADLINE_MS,
  SKILL_SUGGESTION_KEY,
  SKILL_SUGGESTION_SLOT,
  skillSuggestionAskOf,
  skillSuggestionBlockOf,
  recordedSuggestionIn,
  SKILL_SUGGESTION_VIEW,
  skillSuggestionOf,
  skillSuggestionStateIn,
  type SkillSuggestionState,
  type SuggestionViewState,
} from '../core'
import { catalogueOf } from './catalogue-source'
import { listingEntriesOf } from './listing'
import type { SkillsPodOptions } from './resources'

const ORDER = { stage: EStage.Observe, nudge: 10 }

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

type ContextDraft = Extract<EventDraft, { type: 'context-loaded' }>

type Flight = {
  turn: AbortSignal
  prompt: string
  controller: AbortController
  settled: boolean
  taken: boolean
  draft: ContextDraft | undefined
}

const promptOf = (input: SkillSuggestionState): string =>
  JSON.stringify([input.trigger ?? null, input.turns.at(-1)?.operator ?? null])

const draftOf = async (args: {
  ctx: PluginPodContext
  options: SkillsPodOptions
  input: SkillSuggestionState
  signal: AbortSignal
}): Promise<ContextDraft | undefined> => {
  const { ctx, options, input } = args
  if (!ctx.classifier.status().on) return undefined
  const catalogue = await catalogueOf({ ctx, options })
  if (catalogue === null) return undefined
  const ask = skillSuggestionAskOf({ input, candidates: listingEntriesOf(catalogue) })
  if (ask === undefined) return undefined
  if (options.suggests !== undefined && !(await options.suggests(ctx))) return undefined
  const outcome = await ctx.classifier.classify({
    state: ask.state,
    questions: ask.questions,
    signal: AbortSignal.any([args.signal, AbortSignal.timeout(SKILL_SUGGEST_DEADLINE_MS)]),
    purpose: EModelPurpose.SkillSuggest,
  })
  if (!outcome.ok) {
    ctx.log(`skill suggestion skipped: ${outcome.fault}: ${outcome.detail}`)
    return undefined
  }
  const suggestion = skillSuggestionOf({ answers: outcome.answers, names: ask.names })
  if (suggestion === undefined) return undefined
  return {
    type: 'context-loaded',
    slot: SKILL_SUGGESTION_SLOT,
    key: SKILL_SUGGESTION_KEY,
    content: skillSuggestionBlockOf(suggestion),
    ...(input.trigger === undefined ? {} : { triggeredBy: input.trigger }),
  }
}

const startFlight = (args: {
  ctx: PluginPodContext
  options: SkillsPodOptions
  input: SkillSuggestionState
  turn: AbortSignal
}): Flight => {
  const controller = new AbortController()
  const flight: Flight = {
    turn: args.turn,
    prompt: promptOf(args.input),
    controller,
    settled: false,
    taken: false,
    draft: undefined,
  }
  draftOf({
    ctx: args.ctx,
    options: args.options,
    input: args.input,
    signal: AbortSignal.any([args.turn, controller.signal]),
  })
    .catch((error: unknown) => {
      args.ctx.log(`skill suggestion skipped: ${messageOf(error)}`)
      return undefined
    })
    .then((draft) => {
      flight.draft = draft
      flight.settled = true
    })
  return flight
}

const alreadySuggested = (args: { ctx: PluginPodContext; draft: ContextDraft }): boolean => {
  const { triggeredBy } = args.draft
  if (triggeredBy === undefined) return false
  return args.ctx.view<SuggestionViewState>(SKILL_SUGGESTION_VIEW).triggers.includes(triggeredBy)
}

const withSuggestion = async (args: {
  ctx: PluginPodContext
  draft: ContextDraft
  assembled: Assembled
}): Promise<Assembled> => {
  const { draft } = args
  if (alreadySuggested({ ctx: args.ctx, draft })) return args.assembled
  await args.ctx.append([draft])
  const recorded = recordedSuggestionIn({
    state: args.ctx.view<SuggestionViewState>(SKILL_SUGGESTION_VIEW),
    content: draft.content,
  })
  if (recorded === undefined) return args.assembled
  const text = contextBlock({ slot: draft.slot, key: draft.key, content: draft.content })
  return {
    ...args.assembled,
    messages: [
      ...args.assembled.messages,
      {
        message: { role: 'user', content: [{ type: 'text', text }] },
        origin: { eventId: recorded.id, seq: recorded.seq },
      },
    ],
  }
}

export const skillsSuggestionHook = (args: {
  ctx: PluginPodContext
  options: SkillsPodOptions
}): RegisteredHook<BeforeStep> => {
  let flight: Flight | undefined

  const stepOf = async (step: { assembled: Assembled; signal: AbortSignal }) => {
    const { assembled, signal } = step
    const input = skillSuggestionStateIn(args.ctx.view<SuggestionViewState>(SKILL_SUGGESTION_VIEW))
    const current = flight
    if (
      current !== undefined &&
      current.turn === signal &&
      (input === undefined || promptOf(input) === current.prompt)
    ) {
      if (current.taken || !current.settled) return assembled
      current.taken = true
      if (current.draft === undefined) return assembled
      return await withSuggestion({ ctx: args.ctx, draft: current.draft, assembled })
    }
    current?.controller.abort()
    flight = undefined
    if (input === undefined) return assembled
    flight = startFlight({ ...args, input, turn: signal })
    return assembled
  }

  return {
    name: 'skills-suggestion',
    order: ORDER,
    awaited: true,
    run: async ({ assembled, signal }) =>
      await stepOf({ assembled, signal }).catch((error: unknown) => {
        args.ctx.log(`skill suggestion skipped: ${messageOf(error)}`)
        return assembled
      }),
  }
}
