import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class AdvisorFragment extends PromptFragment {
  readonly id = 'tools.advisor'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return 'Call `advisor` with one specific question when you are about to commit to an approach on non-trivial work, when you have failed twice at the same problem, or before you report a hard task as done. The advisor sees this whole conversation but cannot run tools. Weigh its answer against the evidence; it is advice, not an order. Do not call it for routine steps.'
  }
}
