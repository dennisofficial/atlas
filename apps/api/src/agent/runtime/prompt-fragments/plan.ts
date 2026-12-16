import { EPromptGroup, PromptFragment, type PromptContext } from '@dltech/atlas-core'

export class TaskListFragment extends PromptFragment {
  readonly id = 'plan.task-list'

  override applies(ctx: PromptContext): boolean {
    return ctx.groups.includes(EPromptGroup.MainThread)
  }

  text(): string {
    return '- Task list: Use `task_write` when a checklist helps the operator follow substantial work. Keep it current.'
  }
}
