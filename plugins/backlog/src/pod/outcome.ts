import { messageOf, type ToolOutcome } from '@dltech/atlas-core'
import type { BacklogOutcome } from '@dltech/atlas-protocol'

import type { EBacklogAction } from './schema'

export const done = (args: { text: string; output: unknown }): ToolOutcome => ({
  ok: true,
  output: args.output,
  modelText: args.text,
})

export const attempted = async (run: () => Promise<ToolOutcome>): Promise<ToolOutcome> => {
  try {
    return await run()
  } catch (error) {
    return { ok: false, reason: messageOf(error) }
  }
}

export const outcomeOf = (args: {
  action: EBacklogAction
  outcome: BacklogOutcome
  refusedAs: string
  text: string
}): ToolOutcome => {
  const { action, outcome } = args
  const { item } = outcome
  const facts = { action, number: item.number, title: item.title, state: item.state }
  if (outcome.ok) return done({ text: args.text, output: { ...facts, ok: true } })
  return done({
    text: `${args.refusedAs}: ${outcome.message}.`,
    output: { ...facts, ok: false, refusal: outcome.refusal, holder: outcome.holder },
  })
}
