import { createHash } from 'node:crypto'

import { foldKeyOf, type PluginViewFold } from '@dltech/atlas-core'

const known = new WeakMap<readonly PluginViewFold[], string>()

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export const hostFoldVersionOf = (views: readonly PluginViewFold[]): string => {
  const cached = known.get(views)
  if (cached !== undefined) return cached
  const key = foldKeyOf({ views, sha256 })
  known.set(views, key)
  return key
}
