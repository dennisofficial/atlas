import {
  actionPriorityOf,
  cloudActionsOf,
  cloudFailuresOf,
  SHOWN_ACTION_GROUPS,
  thinkingLabel,
  type ActionGroup,
} from './format/actions'
import { EWorkAction, type WorkCall } from './work-call'

export enum EWorkStep {
  Thought = 'thought',
  Call = 'call',
}

export type WorkStep =
  | { kind: EWorkStep.Thought; live: boolean }
  | { kind: EWorkStep.Call; call: WorkCall }

export type WorkSegmentSummary = {
  actions: string
  failures: number
  live: string | null
}

export { cloudFailuresOf as failuresLabelOf }

const COUNTS_FILES: readonly EWorkAction[] = [EWorkAction.Edit, EWorkAction.Read]

type Group = { action: EWorkAction; first: number; calls: WorkCall[] }

function amountOf(group: Group): number {
  if (!COUNTS_FILES.includes(group.action)) return group.calls.length
  const paths = new Set<string>()
  let pathless = 0
  for (const call of group.calls) {
    if (call.path === null) pathless += 1
    else paths.add(call.path)
  }
  return paths.size + pathless
}

function groupsOf(calls: readonly WorkCall[]): Group[] {
  const groups = new Map<EWorkAction, Group>()
  calls.forEach((call, index) => {
    const group = groups.get(call.action)
    if (group === undefined) {
      groups.set(call.action, { action: call.action, first: index, calls: [call] })
      return
    }
    group.calls.push(call)
  })
  return [...groups.values()]
}

function shownGroups(calls: readonly WorkCall[]): { groups: ActionGroup[]; rest: number } {
  const shown = groupsOf(calls)
    .sort((a, b) => actionPriorityOf(a.action) - actionPriorityOf(b.action) || a.first - b.first)
    .slice(0, SHOWN_ACTION_GROUPS)
    .sort((a, b) => a.first - b.first)
  const groups = shown.map((group) => ({
    action: group.action,
    many: amountOf(group),
    first: group.first,
  }))
  const rest = calls.length - shown.reduce((total, group) => total + group.calls.length, 0)
  return { groups, rest }
}

function actionsOf(calls: readonly WorkCall[]): string {
  const { groups, rest } = shownGroups(calls)
  return cloudActionsOf({ groups, rest, calls: calls.length, thoughts: false })
}

function liveOf(steps: readonly WorkStep[]): string | null {
  const open = callsIn(steps).filter((call) => call.running)
  const shown = open.findLast((call) => call.waiting !== true) ?? open.at(-1)
  if (shown !== undefined) return shown.live
  const last = steps.at(-1)
  return last?.kind === EWorkStep.Thought && last.live ? thinkingLabel : null
}

const callsIn = (steps: readonly WorkStep[]): WorkCall[] =>
  steps.flatMap((step) => (step.kind === EWorkStep.Call ? [step.call] : []))

export function workSummaryOf(steps: readonly WorkStep[]): WorkSegmentSummary {
  const calls = callsIn(steps)
  return {
    actions:
      calls.length > 0
        ? actionsOf(calls)
        : cloudActionsOf({ groups: [], rest: 0, calls: 0, thoughts: steps.length > 0 }),
    failures: calls.filter((call) => call.failed).length,
    live: liveOf(steps),
  }
}
