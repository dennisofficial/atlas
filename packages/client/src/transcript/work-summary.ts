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

export const failuresLabelOf = (failures: number): string => `${failures} failed`

const SHOWN_GROUPS = 2

const THOUGHT = 'Thought'
const THINKING = 'Thinking'

const PRIORITY: Record<EWorkAction, number> = {
  [EWorkAction.Edit]: 0,
  [EWorkAction.Command]: 0,
  [EWorkAction.Read]: 1,
  [EWorkAction.Search]: 2,
  [EWorkAction.WebSearch]: 3,
  [EWorkAction.WebPage]: 3,
  [EWorkAction.Browser]: 4,
  [EWorkAction.Other]: 5,
}

const counted = (args: { many: number; one: string; rest: string }): string =>
  `${args.many} ${args.many === 1 ? args.one : args.rest}`

const timesOf = (many: number): string => (many === 1 ? '' : ` ${many} times`)

function clauseOf(args: { action: EWorkAction; many: number }): string {
  const { many } = args
  switch (args.action) {
    case EWorkAction.Edit:
      return `changed ${counted({ many, one: 'file', rest: 'files' })}`
    case EWorkAction.Command:
      return `ran ${counted({ many, one: 'command', rest: 'commands' })}`
    case EWorkAction.Read:
      return `read ${counted({ many, one: 'file', rest: 'files' })}`
    case EWorkAction.Search:
      return `searched the code${timesOf(many)}`
    case EWorkAction.WebSearch:
      return `searched the web${timesOf(many)}`
    case EWorkAction.WebPage:
      return `opened ${counted({ many, one: 'web page', rest: 'web pages' })}`
    case EWorkAction.Browser:
      return `used the browser${timesOf(many)}`
    case EWorkAction.Other:
      return `used ${counted({ many, one: 'tool', rest: 'tools' })}`
  }
}

type Group = { action: EWorkAction; first: number; calls: WorkCall[] }

const COUNTS_FILES: readonly EWorkAction[] = [EWorkAction.Edit, EWorkAction.Read]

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

const capitalised = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`

function actionsOf(calls: readonly WorkCall[]): string {
  const shown = groupsOf(calls)
    .sort((a, b) => PRIORITY[a.action] - PRIORITY[b.action] || a.first - b.first)
    .slice(0, SHOWN_GROUPS)
    .sort((a, b) => a.first - b.first)
  const clauses = shown.map((group) => clauseOf({ action: group.action, many: amountOf(group) }))
  const rest = calls.length - shown.reduce((total, group) => total + group.calls.length, 0)
  const sentence = clauses.join(', ')
  const tail =
    rest > 0 ? ` and ${counted({ many: rest, one: 'other action', rest: 'other actions' })}` : ''
  return capitalised(`${sentence}${tail}`)
}

function liveOf(steps: readonly WorkStep[]): string | null {
  const running = steps.findLast((step) => step.kind === EWorkStep.Call && step.call.running)
  if (running?.kind === EWorkStep.Call) return running.call.live
  const last = steps.at(-1)
  return last?.kind === EWorkStep.Thought && last.live ? THINKING : null
}

const callsIn = (steps: readonly WorkStep[]): WorkCall[] =>
  steps.flatMap((step) => (step.kind === EWorkStep.Call ? [step.call] : []))

export function workSummaryOf(steps: readonly WorkStep[]): WorkSegmentSummary {
  const calls = callsIn(steps)
  return {
    actions: calls.length > 0 ? actionsOf(calls) : steps.length > 0 ? THOUGHT : '',
    failures: calls.filter((call) => call.failed).length,
    live: liveOf(steps),
  }
}
