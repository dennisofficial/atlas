import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class DelegationFragment extends PromptFragment {
  readonly id = 'agents.delegation'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.Delegation)
  }

  text(): string {
    return [
      'Protect your context. Delegate broad searches, log analysis, research and reviews when you need the conclusion but not the intermediate results.',
      'Run independent work in parallel. Give each agent the goal, scope, context and checks it needs. Keep edits separate.',
      'You own the outcome. Verify the combined result.',
    ].join('\n')
  }
}
