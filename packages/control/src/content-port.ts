import type { EChangeFileStatus } from '@dltech/atlas-protocol'

import type { ContextFileRow, ContextFileWrite } from './context-files'

export type BlobWrite = { hash: string; bytes: Uint8Array }

export type BlobRow = { size: number; bytes: Uint8Array }

export type BlobRefWrite = { sessionId: string; hash: string }

export type ChangeBlobWrite = { hash: string; size: number }

export type ChangeBlobRow = { hash: string; size: number; createdAt: number }

export type ChangedFileWrite = {
  path: string
  oldPath: string | null
  status: EChangeFileStatus
  additions: number
  deletions: number
  binary: boolean
  baseHash: string | null
  currentHash: string | null
  size: number | null
}

export type WorktreeChangesWrite = {
  checkoutId: string
  sessionId: string
  repo: string
  worktreePath: string
  base: string | null
  fingerprint: string
  updatedAt: number
  files: readonly ChangedFileWrite[]
}

export type WorktreeChangesSummary = Omit<WorktreeChangesWrite, 'files'>

export type WorktreeChangesRead = WorktreeChangesSummary & {
  files: readonly ChangedFileWrite[]
}

export interface ContentTx {
  insertBlobs(rows: readonly BlobWrite[]): Promise<void>
  insertBlobRefs(rows: readonly BlobRefWrite[]): Promise<void>
  readBlob(params: { hash: string }): Promise<BlobRow | undefined>
  blobsExist(hashes: readonly string[]): Promise<ReadonlySet<string>>
  blobReferencedBy(params: { sessionId: string; hash: string }): Promise<boolean>
  changeBlobsPresent(hashes: readonly string[]): Promise<ReadonlySet<string>>
  upsertChanges(params: {
    sessionId: string
    write: WorktreeChangesWrite
    blobs: readonly ChangeBlobWrite[]
  }): Promise<void>
  readChanges(params: { sessionId: string }): Promise<WorktreeChangesRead[]>
  readChangesSummary(params: { sessionId: string }): Promise<WorktreeChangesSummary[]>
  readChangeFile(params: {
    sessionId: string
    checkoutId: string
    path: string
  }): Promise<ChangedFileWrite | undefined>
  changesUpdatedAt(params: { sessionId: string }): Promise<number | null>
  changeBlobsUnreferenced(params: {
    olderThanMs: number
    limit: number
  }): Promise<readonly ChangeBlobRow[]>
  deleteChangeBlobs(params: { hashes: readonly string[] }): Promise<void>
  upsertContextFiles(params: {
    sessionId: string
    files: readonly ContextFileWrite[]
  }): Promise<void>
  removeContextFiles(params: { sessionId: string; paths: readonly string[] }): Promise<void>
  listContextFiles(params: { sessionId: string }): Promise<readonly ContextFileRow[]>
  markContextRestorePending(params: { sessionId: string; at: string }): Promise<boolean>
  readContextRestorePending(params: { sessionId: string }): Promise<string | undefined>
  consumeContextRestorePending(params: { sessionId: string; pendingAt: string }): Promise<boolean>
  contextFileOf(params: { sessionId: string; path: string }): Promise<ContextFileRow | null>
  contextDigestsReferenced(params: { digests: readonly string[] }): Promise<ReadonlySet<string>>
  lockContextDigest(params: { digest: string }): Promise<void>
}
