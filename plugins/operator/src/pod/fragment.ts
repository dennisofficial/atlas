import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class OperatorInputFragment extends PromptFragment {
  readonly id = 'operator.input'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return [
      '- Private input: Ask for missing credentials with `operator_input` (file) or `operator_shell_input` (stdin).',
      'Never ask for a secret in chat. Never expose it in output, command arguments or another file.',
    ].join(' ')
  }
}
