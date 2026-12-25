import type { CheckpointTx } from '../../port'
import {
  pruneCheckpointsIn,
  readCheckpointRowIn,
  readThreadSummariesIn,
  sweepStaleCheckpointsIn,
  upsertCheckpointIn,
} from './memory-checkpoints'
import type { MemoryTxScope } from './memory-tx-scope'

export const checkpointTxOf = ({ state, clock }: MemoryTxScope): CheckpointTx => ({
  async readCheckpointRow(key) {
    return readCheckpointRowIn({ state, key })
  },
  async upsertCheckpoint(row) {
    return upsertCheckpointIn({ state, row, now: clock() })
  },
  async pruneCheckpoints(params) {
    pruneCheckpointsIn({ state, ...params })
  },
  async sweepStaleCheckpoints(params) {
    sweepStaleCheckpointsIn({ state, now: clock(), ...params })
  },
  async readThreadSummaries(params) {
    return readThreadSummariesIn({ state, ...params })
  },
})
