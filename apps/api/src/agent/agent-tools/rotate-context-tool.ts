import {
  EToolEffect,
  ROTATE_CONTEXT_TOOL_NAME,
  rotateContextInputSchema,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
} from '@dltech/atlas-core'

const description =
  'Replace the history with a handoff brief before your next step. Your files, branch, task list, running shells and sub-agents stay as they are. Call it between tasks when a context notice asks for it: finish the current task and its checks, then rotate before you start the next one, for example after you mark a task-list item completed. Do not stop a task or a check to call it. Only when a notice says the limit is close and the task is too long to finish, call it at the end of the current step. Answer pending questions first. Save key state in $ATLAS_CONTEXT_DIR if permitted and check that the save succeeded before calling this tool. In instructions, name what remains and where to find the evidence. Do not rotate twice in a row.'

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
