import type { RecordEvent } from '../record/event'

export type SplitFacts = {
  edits: number
  commands: number
  reads: number
  agents: number
  gapMinutes: number
  tasks?: string | undefined
}

export type SplitWork = { edits: number; commands: number; reads: number; agents: number }

export const NO_WORK: SplitWork = { edits: 0, commands: 0, reads: 0, agents: 0 }

const EDIT_TOOLS: ReadonlySet<string> = new Set(['edit', 'multi_edit', 'write', 'apply_patch'])

const READ_TOOLS: ReadonlySet<string> = new Set(['read', 'grep', 'glob'])

const COMMAND_TOOLS: ReadonlySet<string> = new Set(['bash', 'shell'])

const AGENT_TOOLS: ReadonlySet<string> = new Set(['agent_spawn', 'spawn_teammate'])

export const workOf = (event: RecordEvent): SplitWork => {
  if (event.type !== 'tool-called') return NO_WORK
  return {
    edits: EDIT_TOOLS.has(event.name) ? 1 : 0,
    commands: COMMAND_TOOLS.has(event.name) ? 1 : 0,
    reads: READ_TOOLS.has(event.name) ? 1 : 0,
    agents: AGENT_TOOLS.has(event.name) ? 1 : 0,
  }
}

export const plusWork = (left: SplitWork, right: SplitWork): SplitWork => ({
  edits: left.edits + right.edits,
  commands: left.commands + right.commands,
  reads: left.reads + right.reads,
  agents: left.agents + right.agents,
})

export type TaskList = { total: number; done: number; now?: string | undefined }

const fieldOf = (value: unknown, name: string): string =>
  typeof value === 'object' && value !== null
    ? String((value as Record<string, unknown>)[name] ?? '')
    : ''

export const taskListOf = (event: RecordEvent): TaskList | undefined => {
  if (event.type !== 'tool-called' || event.name !== 'task_write') return undefined
  const input = event.input
  const tasks =
    typeof input === 'object' && input !== null ? (input as { tasks?: unknown }).tasks : undefined
  if (!Array.isArray(tasks)) return undefined
  const held = tasks.map((task) => ({
    status: fieldOf(task, 'status'),
    text: fieldOf(task, 'text'),
  }))
  const now = held.find((task) => task.status === 'in_progress')?.text
  return {
    total: held.length,
    done: held.filter((task) => task.status === 'completed').length,
    ...(now === undefined || now === '' ? {} : { now }),
  }
}

export const tasksLineOf = (tasks: TaskList | undefined): string | undefined =>
  tasks === undefined || tasks.total === 0
    ? undefined
    : `${tasks.done} of ${tasks.total} done${tasks.now === undefined ? '' : `, now: ${tasks.now}`}`

export const gapMinutesOf = (args: { at: string; lastReplyAt: string | undefined }): number => {
  if (args.lastReplyAt === undefined) return 0
  const gap = Date.parse(args.at) - Date.parse(args.lastReplyAt)
  return Number.isFinite(gap) && gap > 0 ? Math.round(gap / 60_000) : 0
}

export const factsOf = (args: {
  work: SplitWork
  gapMinutes: number
  tasks: TaskList | undefined
}): SplitFacts => {
  const tasks = tasksLineOf(args.tasks)
  return {
    ...args.work,
    gapMinutes: args.gapMinutes,
    ...(tasks === undefined ? {} : { tasks }),
  }
}
