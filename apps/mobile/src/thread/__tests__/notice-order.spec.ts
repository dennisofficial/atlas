import { EEntryKind, type ToolRun, type TranscriptEntry } from '@dltech/atlas-client/transcript'
import { describe, expect, it } from 'bun:test'

import { rowsOf } from '../rows'
import { sampleEntryOf } from './entry-samples'
import { call, idsOf } from './fold-fixtures'

const reply = (key: string): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.ModelSaid],
  key,
  text: 'reading the code',
})

const tools = (key: string): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.ToolsRan],
  key,
  streaming: false,
  run: {
    key,
    openedBy: 'call_read' as ToolRun['openedBy'],
    calls: [call({ name: 'read' })],
  },
})

const NOTICES: readonly [string, TranscriptEntry][] = [
  ['a summary', { ...sampleEntryOf[EEntryKind.HistoryCompacted], key: 'notice', automatic: true }],
  ['a sandbox setup notice', { ...sampleEntryOf[EEntryKind.SandboxNotice], key: 'notice' }],
]

describe('a notice that lands between two runs of work', () => {
  it.each([...NOTICES])('draws %s below the work that ended before it', (_name, notice) => {
    const rows = rowsOf({
      entries: [reply('reply'), tools('before'), notice, tools('after')],
      working: false,
    })

    expect(idsOf(rows)).toEqual(['reply', 'work:before', 'notice', 'work:after'])
  })
})
