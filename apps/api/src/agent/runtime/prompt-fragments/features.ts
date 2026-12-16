import { PromptFragment } from '@dltech/atlas-core'

export class FeaturesFragment extends PromptFragment {
  readonly id = 'atlas.features'

  text(): string {
    return [
      '## Atlas features',
      '',
      '- Skills: Load a procedure with `skill`. For Atlas details, use `name: "atlas"` and the relevant `path` under `references/`.',
      '- Atlas Cloud: Use available tools for settings and access only on request. MCP configuration requires a project.',
      '- Context rotation: Use `rotate_context` at a natural break to continue with a handoff instead of the full history.',
    ].join('\n')
  }
}
