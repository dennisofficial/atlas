import { contextMediaKindOf, contextMimeOf } from '@dltech/atlas-core'
import type { ContextFileRow, ContextFileWrite, ControlPlane } from '@dltech/atlas-control'

import type { ScannedFile } from './daemon-context'

export const CONTEXT_ROWS_MAX_AGE_MS = 60_000

export type RememberedRow = Pick<ContextFileRow, 'path' | 'size' | 'mtimeMs' | 'mime' | 'kind'>

export type ContextRows = { byPath: ReadonlyMap<string, RememberedRow>; remembered: boolean }

type Copy = { byPath: Map<string, RememberedRow>; readAt: number }

const rememberedOf = ({ path, size, mtimeMs, mime, kind }: RememberedRow): RememberedRow => ({
  path,
  size,
  mtimeMs,
  mime,
  kind,
})

export const isStale = (args: { file: ScannedFile; row: RememberedRow | undefined }): boolean => {
  const { file, row } = args
  if (row === undefined || row.size !== file.size || row.mtimeMs !== file.mtimeMs) return true
  if (row.mime !== contextMimeOf(file.path)) return true
  const mediaKind = contextMediaKindOf(file.path)
  return mediaKind !== null && row.kind !== mediaKind
}

export class ContextRowCopy {
  private copy: Copy | undefined

  constructor(
    private readonly args: {
      sessionId: string
      plane: Pick<ControlPlane, 'listContextFiles'>
      now(): number
    },
  ) {}

  async read(): Promise<ContextRows> {
    const at = this.args.now()
    if (this.copy !== undefined && at - this.copy.readAt <= CONTEXT_ROWS_MAX_AGE_MS) {
      return { byPath: this.copy.byPath, remembered: true }
    }
    this.copy = undefined
    const rows = await this.args.plane.listContextFiles({ sessionId: this.args.sessionId })
    const byPath = new Map(rows.map((row) => [row.path, rememberedOf(row)]))
    this.copy = { byPath, readAt: at }
    return { byPath, remembered: false }
  }

  written(write: ContextFileWrite): void {
    this.copy?.byPath.set(write.path, rememberedOf(write))
  }

  removed(paths: readonly string[]): void {
    for (const path of paths) this.copy?.byPath.delete(path)
  }

  forget(): void {
    this.copy = undefined
  }
}
