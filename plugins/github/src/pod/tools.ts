import { subscribedTargetText, type ToolOutcome } from '@dltech/atlas-core'
import {
  ESubscriptionAction,
  SubscriptionTool as ProviderNeutralSubscriptionTool,
  type PluginPodContext,
  type SubscriptionTargetArgs,
  type SubscriptionToolHooks,
} from '@dltech/atlas-plugin-sdk'

import { GITHUB_PROVIDER, GITHUB_RUN_PROVIDER } from '../core'
import {
  isGithubProvider,
  listText,
  PULL_REQUEST_NOTICES,
  subscribeTo,
  unsubscribeFrom,
} from './subscribe'

export { ESubscriptionAction }

const description = [
  'Subscribe this session to an external event source, so its occurrences reach you as notices that wake you. Nothing notifies you about a source you have not subscribed to.',
  'action subscribe needs provider, and takes target. action unsubscribe needs subscriptionId and ends one subscription. action list shows every subscription with its id, label and who created it, plus the providers you can subscribe to.',
  `The providers are ${GITHUB_PROVIDER} and ${GITHUB_RUN_PROVIDER}.`,
  'target is the source: owner/repo#123, a pull request URL or a run URL. Omit it when the provider works it out from this session, such as the pull request or the run of the current branch.',
  'A target that already reached its end, such as a merged pull request or a finished run, delivers that final notice at once and ends the subscription.',
  'The result of action subscribe shows the current state of the target, whether a notice is still coming, and which notices you get.',
  'A subscription lasts until its target completes, you unsubscribe, or its session is archived. Every workflow-run subscription ends after its one notice.',
  `A ${GITHUB_PROVIDER} subscription delivers every notice: ${PULL_REQUEST_NOTICES}. When you only wait for a pull request you do not own to merge, answer the other notices in one line.`,
  'Subscribing again to the same target returns the existing subscription.',
].join(' ')

const list = async (ctx: PluginPodContext): Promise<ToolOutcome> => {
  const subscriptions = await ctx.control.subscriptions.list()
  return {
    ok: true,
    output: { subscriptions },
    modelText: listText(subscriptions),
  }
}

const subscribe = async (
  ctx: PluginPodContext,
  { provider, target, cwd }: SubscriptionTargetArgs,
): Promise<ToolOutcome> => {
  if (!isGithubProvider(provider)) {
    return {
      ok: false,
      reason: `Unknown provider "${provider}". Use ${GITHUB_PROVIDER} or ${GITHUB_RUN_PROVIDER}.`,
    }
  }
  const outcome = await subscribeTo({ ctx, provider, input: target, cwd })
  if (!outcome.ok) return { ok: false, reason: outcome.error }
  const { subscription, existed, target: resolved } = outcome
  const headline = existed ? 'Already subscribed to' : 'Subscribed to'
  const notices =
    subscription.provider === GITHUB_PROVIDER
      ? ` You get every notice: ${PULL_REQUEST_NOTICES}.`
      : ''
  return {
    ok: true,
    output: {
      subscriptionId: subscription.id,
      existed,
      ...(resolved === undefined ? {} : { target: resolved }),
    },
    modelText: `${headline} ${subscription.label} (id ${subscription.id}).${notices}${subscribedTargetText(resolved)}`,
  }
}

const unsubscribe = async (
  ctx: PluginPodContext,
  { subscriptionId }: { subscriptionId: string },
): Promise<ToolOutcome> => {
  const outcome = await unsubscribeFrom({ ctx, subscriptionId })
  if (!outcome.ok) return { ok: false, reason: outcome.error }
  return {
    ok: true,
    output: { subscriptionId },
    modelText: `Unsubscribed from ${outcome.label} (id ${subscriptionId}).`,
  }
}

export class SubscriptionTool extends ProviderNeutralSubscriptionTool {
  constructor(ctx: PluginPodContext) {
    const hooks: SubscriptionToolHooks = {
      description,
      list: () => list(ctx),
      subscribe: (target) => subscribe(ctx, target),
      unsubscribe: (args) => unsubscribe(ctx, args),
    }
    super(hooks)
  }
}
