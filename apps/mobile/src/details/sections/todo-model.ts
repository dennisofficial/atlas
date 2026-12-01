import { EPlanStatus, foldPlan, planTaskLabel, type PlanTask } from '@dltech/atlas-core'

export type TodoRow = { key: number; label: string; status: EPlanStatus }

export type TodoView = {
  title: string
  rows: readonly TodoRow[]
  hidden: number
}

export const todoFoldLabelOf = (args: { hidden: number; expanded: boolean }): string =>
  args.expanded ? 'Show fewer' : `${args.hidden} earlier done`

export const todoViewOf = (args: { tasks: readonly PlanTask[]; expanded: boolean }): TodoView => {
  const done = args.tasks.filter((task) => task.status === EPlanStatus.Completed).length
  const fold = foldPlan({ tasks: args.tasks, expanded: args.expanded })
  return {
    title: `${done} / ${args.tasks.length} tasks`,
    rows: fold.shown.map((task) => ({
      key: task.ordinal,
      label: planTaskLabel(task),
      status: task.status,
    })),
    hidden: fold.hidden,
  }
}
