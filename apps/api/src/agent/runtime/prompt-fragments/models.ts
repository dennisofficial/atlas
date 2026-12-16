import { PromptFragment, type PromptContext } from '@dltech/atlas-core'

const KIMI_MODEL = 'kimi'

export class AnswerInTextFragment extends PromptFragment {
  readonly id = 'models.answer-in-text'

  override applies(ctx: PromptContext): boolean {
    return ctx.provider.modelId.toLowerCase().includes(KIMI_MODEL)
  }

  text(): string {
    return 'Write the answer as message text at the end of every turn. Reasoning alone leaves the operator with no reply.'
  }
}
