import type { CheckpointHeader, CheckpointRow, ControlPlane } from '@dltech/atlas-control'

import type { RecordLoadMeter } from './record-load-meter'

export const checkpointRowOf = (args: {
  plane: ControlPlane
  meter: RecordLoadMeter
  header: CheckpointHeader
  newest: CheckpointRow | undefined
}): Promise<CheckpointRow | undefined> => {
  const { plane, meter, header, newest } = args
  if (newest?.atSeq === header.atSeq) return Promise.resolve(newest)
  return meter.head(() =>
    plane.readCheckpoint({
      threadId: header.threadId,
      foldVersion: header.foldVersion,
      atSeq: header.atSeq,
    }),
  )
}
