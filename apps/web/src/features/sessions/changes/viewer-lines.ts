import { type ChangeDiffLine, EChangeDiffLine } from '@dltech/atlas-session-details'
import type { DiffLine, DiffLineKind } from '@dltech/atlas-ui/ai/diff-viewer'

const VIEWER_KIND_OF: Record<EChangeDiffLine, DiffLineKind> = {
  [EChangeDiffLine.Add]: 'add',
  [EChangeDiffLine.Remove]: 'remove',
  [EChangeDiffLine.Context]: 'context',
  [EChangeDiffLine.Gap]: 'gap',
}

export const toViewerLines = (lines: readonly ChangeDiffLine[]): DiffLine[] =>
  lines.map((line) => ({ ...line, kind: VIEWER_KIND_OF[line.kind] }))
