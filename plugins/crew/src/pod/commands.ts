import type { CommandContext, CommandHandler, CommandResult } from '@dltech/atlas-commands'
import { EKilledBy, parseRef } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import {
  agent,
  agentArgs,
  agentModelSet,
  agentModelSetArgs,
  EAgentAction,
  REFUSAL_AGENT_TEXT,
  REFUSAL_MODEL_REF,
  REFUSAL_NO_SUCH_AGENT,
} from '../core/commands'

const saidClientIdOf = (inboxId: number): string => `agent-say:${inboxId}`

const sayOf = async (args: {
  ctx: PluginPodContext
  agentId: string
  text: string
  clientId: string
}): Promise<CommandResult> => {
  const said = await args.ctx.crew.say({
    agentId: args.agentId,
    text: args.text,
    clientId: args.clientId,
  })
  if (said === undefined) return { kind: 'refused', reason: REFUSAL_NO_SUCH_AGENT }
  args.ctx.log(`said ${args.text.length} characters to ${args.agentId}`)
  return { kind: 'done' }
}

const stopOf = async (args: { ctx: PluginPodContext; agentId: string }): Promise<CommandResult> => {
  try {
    await args.ctx.crew.stop({ agentId: args.agentId, by: EKilledBy.User })
  } catch {
    return { kind: 'refused', reason: REFUSAL_NO_SUCH_AGENT }
  }
  args.ctx.log(`stopped ${args.agentId}`)
  return { kind: 'done' }
}

const appliedOf = async (args: {
  append: CommandContext<unknown>['append']
  inboxId: number
  name: string
}): Promise<void> => {
  await args.append([{ type: 'command-applied', inboxId: args.inboxId, name: args.name }])
}

export const agentHandlerOf =
  (ctx: PluginPodContext): CommandHandler<unknown> =>
  async ({ args, inboxId, append }) => {
    const parsed = agentArgs.safeParse(args)
    if (!parsed.success) return { kind: 'refused', reason: parsed.error.message }
    const { action, agentId, text } = parsed.data
    if (action === EAgentAction.Stop) {
      const stopped = await stopOf({ ctx, agentId })
      if (stopped.kind === 'refused') return stopped
      await appliedOf({ append, inboxId, name: agent.spec.name })
      return stopped
    }
    if (text === undefined) return { kind: 'refused', reason: REFUSAL_AGENT_TEXT }
    const clientId = parsed.data.clientId ?? saidClientIdOf(inboxId)
    const said = await sayOf({ ctx, agentId, text, clientId })
    if (said.kind === 'refused') return said
    await appliedOf({ append, inboxId, name: agent.spec.name })
    return said
  }

export const agentModelSetHandlerOf =
  (ctx: PluginPodContext): CommandHandler<unknown> =>
  async ({ args, inboxId, append }) => {
    const parsed = agentModelSetArgs.safeParse(args)
    if (!parsed.success) return { kind: 'refused', reason: parsed.error.message }
    const { agentId, model, effort, fast } = parsed.data
    const ref = parseRef(model)
    if (ref === undefined) return { kind: 'refused', reason: REFUSAL_MODEL_REF }
    const known = await ctx.crew.setModel({ agentId, choice: { ref, effort, fast: fast === true } })
    if (!known) return { kind: 'refused', reason: REFUSAL_NO_SUCH_AGENT }
    ctx.log(`set the model of ${agentId} to ${model}`)
    await appliedOf({ append, inboxId, name: agentModelSet.spec.name })
    return { kind: 'done' }
  }
