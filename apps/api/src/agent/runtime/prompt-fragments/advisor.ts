import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class AdvisorFragment extends PromptFragment {
  readonly id = 'tools.advisor'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return '- Advisor: Ask `advisor` for a second opinion when uncertainty could be costly. Check its advice against the evidence.'
  }
}
