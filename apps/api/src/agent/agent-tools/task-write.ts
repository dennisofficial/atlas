import {
  EToolEffect,
  PLAN_TASK_LIMIT,
  PLAN_TOOL_NAME,
  planInputSchema,
  planTasks,
  renderPlan,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'

export const TASK_WORD_BUDGET = 6

export const TASK_CHARACTER_BUDGET = 40

const description = [
  'Write the task list. The operator sees it as a checklist in a narrow panel beside the thread.',
  '',
  'Send the full list on each call. This call replaces the list. Remove tasks that are no longer necessary. The position gives the number.',
  '',
  'The operator reads the list at a glance. Write each task like this:',
  `- Use 2 to ${TASK_WORD_BUDGET} words and no more than ${TASK_CHARACTER_BUDGET} characters. The panel cuts longer text.`,
  '- Start with an imperative verb. Write one action per task.',
  '- Use simple technical English: common words, facts only.',
  '- Do not write a path, a glob, a command, a flag or a list of steps.',
  'Good: `Fix the token refresh`, `Add the retry test`, `Check prod health`, `Open the draft PR`.',
  'Bad: `Fix at the source and sweep calls/**`, `Run ci:local, open draft PR, drive to green`.',
  '',
  'The statuses are `pending`, `in_progress` and `completed`. Mark a task `in_progress` when you start it. Mark it `completed` when it is done, in the same call that adds what you learned.',
  '',
  'Give each task an `activeForm`: the same words with the verb in the -ing form. `Fix the token refresh` becomes `Fixing the token refresh`. The panel shows it while the task is in progress. Send it on every task.',
  '',
  `Ordinary work needs no task list. Use one when the operator would otherwise ask what you are doing. Use at most ${PLAN_TASK_LIMIT} tasks.`,
].join('\n')

export class TaskWriteTool extends SchemaTool<typeof planInputSchema> {
  readonly name = PLAN_TOOL_NAME
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = planInputSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run({ input }: ToolRun<typeof planInputSchema>): Promise<ToolOutcome> {
    const tasks = planTasks(input.tasks)

    return { ok: true, output: { tasks }, modelText: renderPlan(tasks) }
  }
}
