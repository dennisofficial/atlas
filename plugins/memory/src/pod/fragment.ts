import {
  EPromptGroup,
  memoryPromptText,
  PromptFragment,
  type PromptContext,
} from '@dltech/atlas-core'

export class MemoryFragment extends PromptFragment {
  readonly id = 'memory.instructions'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return memoryPromptText()
  }
}
