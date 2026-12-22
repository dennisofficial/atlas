import type { Tx } from '@dltech/atlas-db'

import type { CheckpointTx } from '../checkpoint-port'
import {
  pruneCheckpointsIn,
  readCheckpointHeadersIn,
  readCheckpointRowIn,
  readThreadSummariesIn,
  sweepStaleCheckpointsIn,
  upsertCheckpointIn,
} from './postgres-checkpoints'

export const checkpointTxOf = (tx: Tx): CheckpointTx => ({
  async readCheckpointHeaders(params) {
    return readCheckpointHeadersIn({ tx, ...params })
  },
  async readCheckpointRow(key) {
    return readCheckpointRowIn({ tx, key })
  },
  async upsertCheckpoint(row) {
    return upsertCheckpointIn({ tx, row })
  },
  async pruneCheckpoints(params) {
    await pruneCheckpointsIn({ tx, ...params })
  },
  async sweepStaleCheckpoints(params) {
    await sweepStaleCheckpointsIn({ tx, ...params })
  },
  async readThreadSummaries(params) {
    return readThreadSummariesIn({ tx, ...params })
  },
})
