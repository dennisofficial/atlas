import { EBacklogState, type ToolOutcome } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import type { BacklogTargetState } from '@dltech/atlas-protocol'

import { done, outcomeOf } from './outcome'
import { EBacklogAction, type BacklogInput } from './schema'
import { listText, readText } from './text'

type Run = { ctx: PluginPodContext; input: BacklogInput }

const targetStateOf = (input: BacklogInput): BacklogTargetState | undefined => {
  switch (input.state) {
    case undefined:
      return undefined
    case EBacklogState.Dropped:
      return { state: input.state, reason: input.reason ?? '', basis: input.basis }
    case EBacklogState.Shipped:
    case EBacklogState.Found:
      return { state: input.state, note: input.note }
  }
}

export const listBacklog = async ({ ctx, input }: Run): Promise<ToolOutcome> => {
  const { query, states, routine } = input
  const list = await ctx.control.backlog.list({ query, states, routine })
  return done({
    text: listText({ list, query }),
    output: {
      action: EBacklogAction.List,
      total: list.total,
      items: list.items.map((item) => ({
        number: item.number,
        title: item.title,
        state: item.state,
      })),
    },
  })
}

export const readBacklog = async ({ ctx, input }: Run): Promise<ToolOutcome> => {
  const found = await ctx.control.backlog.read({ number: input.item ?? 0 })
  const { number, title, state } = found.item
  return done({
    text: readText(found),
    output: { action: EBacklogAction.Read, number, title, state },
  })
}

export const addBacklog = async ({ ctx, input }: Run): Promise<ToolOutcome> => {
  const { evidence, report, routine, place } = input
  const item = await ctx.control.backlog.add({
    title: input.title ?? '',
    problem: input.problem ?? '',
    evidence,
    report,
    routine,
    place,
  })
  const { number, title, state } = item
  const owner = item.routineName === null ? 'no routine' : `routine "${item.routineName}"`
  return done({
    text: `Added #${number} "${title}" with ${owner}.`,
    output: { action: EBacklogAction.Add, number, title, state },
  })
}

export const updateBacklog = async ({ ctx, input }: Run): Promise<ToolOutcome> => {
  const { title, problem, evidence, report, routine, place, pullRequest } = input
  const number = input.item ?? 0
  const outcome = await ctx.control.backlog.update({
    number,
    title,
    problem,
    evidence,
    report,
    routine,
    place,
    pullRequest,
    to: targetStateOf(input),
  })
  return outcomeOf({
    action: EBacklogAction.Update,
    outcome,
    refusedAs: 'Not changed',
    text: `Updated #${number} "${outcome.item.title}" (state: ${outcome.item.state}).`,
  })
}

export const claimBacklog = async ({ ctx, input }: Run): Promise<ToolOutcome> => {
  const number = input.item ?? 0
  const outcome = await ctx.control.backlog.claim({ number, area: input.area ?? [] })
  const { item } = outcome
  return outcomeOf({
    action: EBacklogAction.Claim,
    outcome,
    refusedAs: 'Not claimed',
    text: `This session holds #${number} "${item.title}" (state: ${item.state}). Area: ${item.area.join(', ')}.`,
  })
}

export const releaseBacklog = async ({ ctx, input }: Run): Promise<ToolOutcome> => {
  const number = input.item ?? 0
  const outcome = await ctx.control.backlog.release({ number, note: input.note })
  return outcomeOf({
    action: EBacklogAction.Release,
    outcome,
    refusedAs: 'Not released',
    text: `Released #${number} "${outcome.item.title}" (state: ${outcome.item.state}).`,
  })
}

const answerRouteOf = (ctx: PluginPodContext): string => {
  if (ctx.subAgent === undefined) {
    return 'the answer comes to the main thread of this session as a message. Continue with other work or end your turn.'
  }
  return 'the answer comes to the main thread of this session as a message, not to you. Continue with your brief, or give your final answer and name the question.'
}

export const askBacklog = async ({ ctx, input }: Run): Promise<ToolOutcome> => {
  const number = input.item ?? 0
  const outcome = await ctx.control.backlog.ask({
    number,
    question: input.question ?? '',
    options: input.options ?? [],
    recommended: input.recommended ?? '',
    why: input.why ?? '',
  })
  return outcomeOf({
    action: EBacklogAction.Ask,
    outcome,
    refusedAs: 'Not asked',
    text: `Asked the operator about #${number}. The claim ended: no session holds the item while it waits. The operator answers in the app, and ${answerRouteOf(ctx)} Do not poll.`,
  })
}
