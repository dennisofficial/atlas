import { EMPTY_POD, type PodSlot } from '@dltech/atlas-plugin-sdk'

import { CiFeedFragment } from './ci-fragment'
import { ciWatchHooks } from './ci-watch-hook'
import { PublishBranchTool } from './publish-tool'
import { SubscriptionTool } from './tools'

export { BotPublishingFragment } from './bot-fragment'
export { CI_WATCH_DENY_REASON } from './ci-watch-hook'
export { CiFeedFragment } from './ci-fragment'
export { githubIdentityLookup } from './identity'
export type { GitIdentity, IdentityLookup } from './identity'

export const githubPod: PodSlot = {
  ...EMPTY_POD,
  childDeny: ['subscription'],
  tools: (ctx) => [
    new SubscriptionTool(ctx),
    ...(ctx.bot === undefined ? [] : [new PublishBranchTool({ call: ctx.call, bot: ctx.bot })]),
  ],
  hooks: ciWatchHooks,
  prompts: [new CiFeedFragment()],
}
