import type { Tx } from '@dltech/atlas-db'

import type { ContentTx } from '../content-port'
import {
  blobHashesPresent,
  blobReferencedIn,
  insertBlobRefRows,
  insertBlobRows,
  readBlobRow,
} from './postgres-blobs'
import {
  changeBlobHashesPresentIn,
  changeBlobsUnreferencedIn,
  changesUpdatedAtIn,
  deleteChangeBlobRowsIn,
  readChangeFileIn,
  readChangesIn,
  readChangesSummaryIn,
  upsertChangesIn,
} from './postgres-changes'
import {
  contextDigestsReferencedIn,
  contextFileIn,
  listContextFilesIn,
  lockContextDigestIn,
  removeContextFilesIn,
  upsertContextFilesIn,
} from './postgres-context-files'
import {
  consumeContextRestorePendingIn,
  markContextRestorePendingIn,
  readContextRestorePendingIn,
} from './postgres-context-restore'

export const contentTxOf = (tx: Tx): ContentTx => ({
  async insertBlobs(rows) {
    await insertBlobRows(tx, rows)
  },
  async insertBlobRefs(rows) {
    await insertBlobRefRows(tx, rows)
  },
  async readBlob(params) {
    return readBlobRow(tx, params.hash)
  },
  async blobsExist(hashes) {
    return blobHashesPresent(tx, hashes)
  },
  async blobReferencedBy(params) {
    return blobReferencedIn(tx, params)
  },
  async changeBlobsPresent(hashes) {
    return changeBlobHashesPresentIn(tx, hashes)
  },
  async upsertChanges(params) {
    await upsertChangesIn({ tx, ...params })
  },
  async readChanges(params) {
    return readChangesIn({ tx, ...params })
  },
  async readChangesSummary(params) {
    return readChangesSummaryIn({ tx, ...params })
  },
  async readChangeFile(params) {
    return readChangeFileIn({ tx, ...params })
  },
  async changesUpdatedAt(params) {
    return changesUpdatedAtIn({ tx, ...params })
  },
  async changeBlobsUnreferenced(params) {
    return changeBlobsUnreferencedIn({ tx, ...params })
  },
  async deleteChangeBlobs(params) {
    await deleteChangeBlobRowsIn({ tx, ...params })
  },
  async upsertContextFiles(params) {
    await upsertContextFilesIn({ tx, ...params })
  },
  async removeContextFiles(params) {
    await removeContextFilesIn({ tx, ...params })
  },
  async listContextFiles(params) {
    return listContextFilesIn({ tx, ...params })
  },
  async markContextRestorePending(params) {
    return markContextRestorePendingIn({ tx, ...params })
  },
  async readContextRestorePending(params) {
    return readContextRestorePendingIn({ tx, ...params })
  },
  async consumeContextRestorePending(params) {
    return consumeContextRestorePendingIn({ tx, ...params })
  },
  async contextFileOf(params) {
    return contextFileIn({ tx, ...params })
  },
  async contextDigestsReferenced(params) {
    return contextDigestsReferencedIn({ tx, ...params })
  },
  async lockContextDigest(params) {
    await lockContextDigestIn({ tx, ...params })
  },
})
