import { diffLines } from '@dltech/atlas-session-details'
import type { DiffLine } from '@dltech/atlas-ui/ai/diff-viewer'

import { toViewerLines } from './viewer-lines'

type WorkerScope = {
  onmessage: ((event: MessageEvent<{ before: string; after: string }>) => void) | null
  postMessage: (lines: DiffLine[]) => void
}

const scope = globalThis as unknown as WorkerScope

scope.onmessage = (event) => {
  scope.postMessage(toViewerLines(diffLines(event.data)))
}
