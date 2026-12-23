import { PromptFragment } from '@dltech/atlas-core'

export class FeaturesFragment extends PromptFragment {
  readonly id = 'atlas.features'

  text(): string {
    return [
      '## Atlas features',
      '',
      '- Skills: Load a procedure with `skill`. For Atlas details, use `name: "atlas"` and the relevant `path` under `references/`.',
      '- Atlas Cloud: Use available tools for settings and access only on request. MCP configuration requires a project.',
      '- Context rotation: When a context notice asks for it, finish the current task and its checks, then call `rotate_context` before you start the next task. If no work remains, finish without rotating. A tool finishing is not a reason to rotate.',
    ].join('\n')
  }
}
