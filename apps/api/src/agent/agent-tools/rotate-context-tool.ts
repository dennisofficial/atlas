import {
  EToolEffect,
  ROTATE_CONTEXT_TOOL_NAME,
  rotateContextInputSchema,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
} from '@dltech/atlas-core'

const description =
  'Rotate your own context. Before your next model step, one model call writes a handoff brief of the work so far: the goal, what is done, the next step, key files, open questions, the plan and dead ends. The brief then replaces your whole history in the context window, and you go on from it. Your files, branch, task list, running shells and sub-agents stay as they are. Use it at a natural break when the context is large and the history is no longer needed in full, for example after finishing a sub-task. instructions is optional: say what the brief must keep or what comes next. Do not call it twice in a row; nothing new would be in the second brief.'

export const ROTATE_CONTEXT_MODEL_TEXT =
  'The context rotates before your next model step. You go on from a handoff brief of the work so far.'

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
