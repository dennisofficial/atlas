import { projectorOf } from './event-policy-nested'
import type { NestedContext } from './event-policy-nested-values'
import type { EventPolicy, EventPolicyMark } from './event-policy-types'

export type Out = Record<string, unknown>

/** The flags every nested projection and prose field reads. */
export const contextOf = (policy: EventPolicy): NestedContext => ({
  keepErrorText: policy.includeErrorText !== false,
  keepAssistantText: policy.includeAssistantText !== false,
  keepPaths: policy.includePaths !== false,
})

export const keptOf = (args: {
  source: object
  type: string
  keys: readonly string[]
  context: NestedContext
}): Out => {
  const record = args.source as Record<string, unknown>
  const kept: Out = {}
  for (const key of args.keys) {
    const value = record[key]
    if (value === undefined) continue
    const projector = projectorOf(args.type, key)
    const projected = projector === undefined ? value : projector(value, args.context)
    if (projected !== undefined) kept[key] = projected
  }
  return kept
}

export const markedOf = (args: { row: Out; mark: EventPolicyMark; add?: Out }): Out => ({
  ...args.row,
  ...args.add,
  policy: args.mark,
})

export const withoutKey = (row: Out): Out => {
  const copy = { ...row }
  delete copy.key
  return copy
}
