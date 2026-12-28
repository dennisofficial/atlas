import {
  EToolEffect,
  ROTATE_CONTEXT_TOOL_NAME,
  rotateContextInputSchema,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
} from '@dltech/atlas-core'

const description =
  'Replace the history with a handoff brief before your next step. Your files, branch, task list, running shells and sub-agents stay as they are. Atlas also summarizes the older history or rotates on its own, so you never have to wait for this. A sub-agent has one brief, so it calls it inside that brief: after the piece of work it is on, before the next piece. Any other thread calls it only in two cases. First, the whole current request is delivered and you start a different request. A completed task-list item, a wait for CI or a sub-agent, and a follow-up from the operator are part of the current request, so do not call it for them. Second, a notice says the limit is close: finish the current task and its checks, then call it, or call it at the end of the current step when the task is too long. If a notice says to rotate now, finish only the current step, then call it. Answer pending questions first. Save key state in $ATLAS_CONTEXT_DIR if permitted and check that the save succeeded before calling this tool. In instructions, name what remains and where to find the evidence. Do not rotate twice in a row.'

export const ROTATE_CONTEXT_MODEL_TEXT =
  'Rotation requested. Before your next model step, Atlas writes a handoff brief and replaces your history with it. If the rotation fails, a notice tells you so and your history stays as it is.'

export class RotateContextTool extends SchemaTool<typeof rotateContextInputSchema> {
  readonly name = ROTATE_CONTEXT_TOOL_NAME
  readonly description = description
  readonly effect = EToolEffect.Read
  readonly inputSchema = rotateContextInputSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(): Promise<ToolOutcome> {
    return { ok: true, output: {}, modelText: ROTATE_CONTEXT_MODEL_TEXT }
  }
}
