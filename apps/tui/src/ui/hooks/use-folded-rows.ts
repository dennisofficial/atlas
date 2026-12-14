import { useMemo } from 'react'

import { EFoldRowKind, foldedRowsOf, type FoldRow } from '../../store/turn-folds'
import { ESpawnDisplayKind, type SpawnDisplayEntry } from '../components/blocks/spawn-entries'
import type { TranscriptRow } from '../components/transcript-entries'

export function useFoldedRows(args: {
  displays: readonly SpawnDisplayEntry[]
  running: boolean
  opened: ReadonlySet<string>
}): readonly TranscriptRow[] {
  const { displays, running, opened } = args
  return useMemo(
    () =>
      foldedRowsOf<TranscriptRow>({
        rows: displays,
        entryOf: (row) => (row.kind === ESpawnDisplayKind.Entry ? row.entry : undefined),
        rowOf: (entry) => ({ kind: ESpawnDisplayKind.Entry, key: entry.key, entry }),
        running,
        openFolds: opened,
        foldRowOf: (fold, open): FoldRow => ({
          kind: EFoldRowKind.Fold,
          key: fold.id,
          label: fold.label,
          open,
          files: fold.span.files,
        }),
      }),
    [displays, running, opened],
  )
}
