import { EWorkAction } from '../work-call'

export type ActionGroup = { action: EWorkAction; many: number; first: number }

const THOUGHT = 'Thought'
const THINKING = 'Thinking'

export const SHOWN_ACTION_GROUPS = 2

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

const capitalised = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`

export const actionPriorityOf = (action: EWorkAction): number => PRIORITY[action]

export function cloudActionsOf(args: {
  groups: readonly ActionGroup[]
  rest: number
  calls: number
  thoughts: boolean
}): string {
  if (args.calls === 0) return args.thoughts ? THOUGHT : ''
  const sentences = args.groups.map((group) => clauseOf(group))
  const tail =
    args.rest > 0
      ? ` and ${counted({ many: args.rest, one: 'other action', rest: 'other actions' })}`
      : ''
  return capitalised(`${sentences.join(', ')}${tail}`)
}

export const cloudFailuresOf = (failures: number): string => `${failures} failed`

export const thinkingLabel = THINKING
export const thoughtLabel = THOUGHT
