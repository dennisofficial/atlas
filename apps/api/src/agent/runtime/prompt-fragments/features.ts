import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

const MAIN_THREAD_ROTATION =
  '- Context rotation: After a context notice, keep working until the whole current request is delivered, then call `rotate_context` before you start a different request. If the notice says the limit is close, finish the current task and its checks, then call it. A completed task-list item or a wait is not a reason to rotate. If a notice says to rotate now, finish only the current step, then call it. If no work remains, finish without rotating.'

const SUB_AGENT_ROTATION =
  '- Context rotation: Your whole brief is one request. After a context notice, finish the piece of the brief you are on, save what the brief still needs to `$ATLAS_CONTEXT_DIR`, then call `rotate_context` before the next piece. If only the final checks and your report remain, finish without rotating.'

export class FeaturesFragment extends PromptFragment {
  readonly id = 'atlas.features'

  text(ctx: PromptContext): string {
    return [
      '## Atlas features',
      '',
      '- Skills: Load a procedure with `skill`. For Atlas details, use `name: "atlas"` and the relevant `path` under `references/`.',
      '- Atlas Cloud: Use available tools for settings and access only on request. MCP configuration requires a project.',
      ctx.groups.includes(EPromptGroup.MainThread) ? MAIN_THREAD_ROTATION : SUB_AGENT_ROTATION,
    ].join('\n')
  }
}
