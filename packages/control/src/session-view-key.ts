import { sessionViewKeyOf, type PluginViewFold } from '@dltech/atlas-core'

const NO_VIEWS: readonly PluginViewFold[] = []

const known = new WeakMap<readonly PluginViewFold[], string>()

export const sessionViewKeyFor = (views: readonly PluginViewFold[] | undefined): string => {
  const held = views ?? NO_VIEWS
  const cached = known.get(held)
  if (cached !== undefined) return cached
  const key = sessionViewKeyOf({ views: held })
  known.set(held, key)
  return key
}
