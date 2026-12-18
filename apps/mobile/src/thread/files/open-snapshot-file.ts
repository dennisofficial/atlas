import type { FileSnapshot } from '@dltech/atlas-client/transcript'
import { router } from 'expo-router'

import { snapshotFileHrefOf } from './snapshot-link'

export const openSnapshotFile = (args: { sessionId: string; snapshot: FileSnapshot }) => {
  router.push(snapshotFileHrefOf(args))
}
