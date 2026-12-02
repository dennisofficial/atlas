import { contextMediaKindOf } from '@dltech/atlas-core'
import type { ChangedFile, SessionStatusOutput } from '@dltech/atlas-protocol'

export const diffKeyOf = (file: ChangedFile): string =>
  `${file.baseHash ?? '-'}:${file.currentHash ?? '-'}`

export const hasDiffOf = (file: ChangedFile): boolean =>
  contextMediaKindOf(file.path) === null &&
  !file.binary &&
  (file.baseHash !== null || file.currentHash !== null)

export function byteSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kilobytes = bytes / 1024
  if (kilobytes < 1024) return `${kilobytes.toFixed(1)} KB`
  return `${(kilobytes / 1024).toFixed(1)} MB`
}

export const changesSignalOf = (status: SessionStatusOutput | undefined): string =>
  status === undefined ? 'no-status' : `${status.state}:${status.since ?? ''}`
