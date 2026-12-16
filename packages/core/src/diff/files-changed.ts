import { z } from 'zod'

import { parseUnifiedDiff } from './parse'

export type FilesChanged = { count: number; added: number; removed: number }

export const filesChangedSchema = z.object({
  count: z.number().int().nonnegative(),
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
})

export class FileChangeCounter {
  private readonly paths = new Set<string>()
  private added = 0
  private removed = 0

  add(patch: string): boolean {
    const before = this.paths.size
    let linesChanged = false
    for (const file of parseUnifiedDiff(patch)) {
      this.paths.add(file.path)
      this.added += file.added
      this.removed += file.removed
      if (file.added > 0 || file.removed > 0) linesChanged = true
    }
    return linesChanged || this.paths.size !== before
  }

  totals(): FilesChanged | null {
    if (this.paths.size === 0) return null
    return { count: this.paths.size, added: this.added, removed: this.removed }
  }
}

export function filesChangedOf(patches: readonly string[]): FilesChanged | null {
  const counter = new FileChangeCounter()
  for (const patch of patches) counter.add(patch)
  return counter.totals()
}
