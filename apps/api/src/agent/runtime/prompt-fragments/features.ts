import { PromptFragment } from '@dltech/atlas-core'

export class FeaturesFragment extends PromptFragment {
  readonly id = 'atlas.features'

  text(): string {
    return [
      '## Atlas features',
      '',
      '- Skills: Load a procedure with `skill`. For Atlas details, use `name: "atlas"` and the relevant `path` under `references/`.',
      '- Atlas Cloud: Use available tools for settings and access only on request. MCP configuration requires a project.',
      '- Context rotation: After a context notice, keep working until the whole current request is delivered, then call `rotate_context` before you start a different request. If the notice says the limit is close, finish the current task and its checks, then call it. A completed task-list item or a wait is not a reason to rotate. If no work remains, finish without rotating.',
    ].join('\n')
  }
}
