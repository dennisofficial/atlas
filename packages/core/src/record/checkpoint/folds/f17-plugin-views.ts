import { EPluginViewEvents, type PluginViewFold } from '../../views/plugin-view'
import { isCached, type StepInput } from '../types'

export type PluginViewsFold = Readonly<Record<string, unknown>>

export const initial: PluginViewsFold = {}

const seesOf = (args: { view: PluginViewFold; input: StepInput }): boolean => {
  if (args.view.events === EPluginViewEvents.Visible) return args.input.visible
  if (args.view.events === EPluginViewEvents.Surviving) return args.input.surviving
  return isCached(args.input)
}

export const step = (args: {
  bag: PluginViewsFold
  views: readonly PluginViewFold[]
  input: StepInput
}): PluginViewsFold => {
  let next: Record<string, unknown> | undefined
  for (const view of args.views) {
    if (!seesOf({ view, input: args.input })) continue
    const known = Object.hasOwn(args.bag, view.name)
    const current = known ? args.bag[view.name] : view.initial
    const folded = view.fold(current, args.input.event)
    if (Object.is(folded, current)) continue
    next ??= { ...args.bag }
    next[view.name] = folded
  }
  return next ?? args.bag
}
