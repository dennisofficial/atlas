import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class TaskListFragment extends PromptFragment {
  readonly id = 'plan.task-list'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return [
      'Open a task list for work of several distinct steps or for an explicit list. Skip it for a',
      'single step. Skip it for a question. Keep exactly one task in progress. A failing test, a',
      'partial change or an unresolved error keeps a task open, and what blocked it becomes a task of',
      'its own.',
    ].join('\n')
  }
}
