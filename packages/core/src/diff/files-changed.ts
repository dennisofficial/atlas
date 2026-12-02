import { z } from 'zod'

import { parseUnifiedDiff } from './parse'

export type FilesChanged = { count: number; added: number; removed: number }

export const filesChangedSchema = z.object({
  count: z.number().int().nonnegative(),
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
})

export function filesChangedOf(patches: readonly string[]): FilesChanged | null {
  const paths = new Set<string>()
  let added = 0
  let removed = 0
  for (const patch of patches) {
    for (const file of parseUnifiedDiff(patch)) {
      paths.add(file.path)
      added += file.added
      removed += file.removed
    }
  }
  if (paths.size === 0) return null
  return { count: paths.size, added, removed }
}
