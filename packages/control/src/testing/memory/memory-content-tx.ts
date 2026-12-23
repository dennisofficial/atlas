import { ESessionChangeDomain } from '@dltech/atlas-protocol'

import type { ContentTx } from '../../port'
import { blobHashesPresent, insertBlobRows, readBlobRow } from './memory-blobs'
import {
  changeBlobsUnreferencedIn,
  changesUpdatedAtIn,
  deleteChangeBlobRowsIn,
  readChangeFileIn,
  readChangesIn,
  readChangesSummaryIn,
  upsertChangesIn,
} from './memory-changes'
import {
  contextDigestsReferencedIn,
  contextFileIn,
  listContextFilesIn,
  removeContextFilesIn,
  upsertContextFilesIn,
} from './memory-context-files'
import {
  consumeContextRestorePendingIn,
  markContextRestorePendingIn,
  readContextRestorePendingIn,
} from './memory-context-restore'
import { refKey } from './memory-state'
import type { MemoryTxScope } from './memory-tx-scope'

export const contentTxOf = ({ state, clock, pending }: MemoryTxScope): ContentTx => ({
  async insertBlobs(rows) {
    insertBlobRows(state.blobs, rows)
  },
  async insertBlobRefs(rows) {
    for (const row of rows) state.blobRefs.add(refKey(row))
  },
  async readBlob(params) {
    return readBlobRow(state.blobs, params.hash)
  },
  async blobsExist(hashes) {
    return blobHashesPresent(state.blobs, hashes)
  },
  async blobReferencedBy(params) {
    return state.blobRefs.has(refKey(params))
  },
  async changeBlobsPresent(hashes) {
    return new Set(hashes.filter((hash) => state.changeBlobs.has(hash)))
  },
  async upsertChanges({ sessionId, write, blobs }) {
    upsertChangesIn({ state, write, blobs, at: Date.parse(clock()) })
    pending.push({ sessionId, domains: [ESessionChangeDomain.Worktree] })
  },
  async readChanges(params) {
    return readChangesIn({ state, ...params })
  },
  async readChangesSummary(params) {
    return readChangesSummaryIn({ state, ...params })
  },
  async readChangeFile(params) {
    return readChangeFileIn({ state, ...params })
  },
  async changesUpdatedAt(params) {
    return changesUpdatedAtIn({ state, ...params })
  },
  async changeBlobsUnreferenced(params) {
    return changeBlobsUnreferencedIn({ state, now: Date.parse(clock()), ...params })
  },
  async deleteChangeBlobs(params) {
    deleteChangeBlobRowsIn({ state, ...params })
  },
  async upsertContextFiles(params) {
    upsertContextFilesIn({ state, at: Date.parse(clock()), ...params })
  },
  async removeContextFiles(params) {
    removeContextFilesIn({ state, ...params })
  },
  async listContextFiles(params) {
    return listContextFilesIn({ state, ...params })
  },
  async markContextRestorePending(params) {
    return markContextRestorePendingIn({ state, ...params })
  },
  async readContextRestorePending(params) {
    return readContextRestorePendingIn({ state, ...params })
  },
  async consumeContextRestorePending(params) {
    return consumeContextRestorePendingIn({ state, ...params })
  },
  async contextFileOf(params) {
    return contextFileIn({ state, ...params })
  },
  async contextDigestsReferenced(params) {
    return contextDigestsReferencedIn({ state, ...params })
  },
  async lockContextDigest() {},
})
