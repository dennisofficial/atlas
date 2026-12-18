import { PromptFragment } from '@dltech/atlas-core'

export class FeaturesFragment extends PromptFragment {
  readonly id = 'atlas.features'

  text(): string {
    return [
      '## Atlas features',
      '',
      '- Skills: Load a procedure with `skill`. For Atlas details, use `name: "atlas"` and the relevant `path` under `references/`.',
      '- Atlas Cloud: Use available tools for settings and access only on request. MCP configuration requires a project.',
      '- Context rotation: `rotate_context` is optional. Consider it between tasks or phases if the context is large and substantial work remains. Finish all work in flight first. A tool finishing is not a reason to rotate.',
    ].join('\n')
  }
}
