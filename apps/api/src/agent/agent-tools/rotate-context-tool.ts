import {
  EToolEffect,
  ROTATE_CONTEXT_TOOL_NAME,
  rotateContextInputSchema,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
} from '@dltech/atlas-core'

const description =
  'Replace the history with a handoff brief before your next step. Your files, branch, task list, running shells and sub-agents stay as they are. Use only between tasks, once all work in flight is finished and the next task can proceed from a brief, for example after you mark a task-list item completed. Never call it in the middle of a task or a check. Answer pending questions first. Save key state in $ATLAS_CONTEXT_DIR if permitted and check that the save succeeded before calling this tool. In instructions, name what remains and where to find the evidence. Do not rotate twice in a row.'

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
