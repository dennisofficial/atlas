import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

const MAIN_THREAD_ROTATION =
  '- Context rotation: Atlas summarizes the older history or starts a fresh context by itself when this thread grows large, so nothing is asked of you. You can also call `rotate_context` yourself once the whole current request is delivered and you start a different request. If a context notice arrives, follow it: finish the current task and its checks before you call the tool, and when it says to rotate now, finish only the current step. A completed task-list item or a wait is not a reason to rotate. If no work remains, finish without rotating.'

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
