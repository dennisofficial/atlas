import {
  CODING_GUIDANCE,
  EPromptGroup,
  PromptFragment,
  type PromptContext,
} from '@dltech/atlas-core'

export class DelegationFragment extends PromptFragment {
  readonly id = 'agents.delegation'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.Delegation)
  }

  text(): string {
    return CODING_GUIDANCE.delegate
  }
}
