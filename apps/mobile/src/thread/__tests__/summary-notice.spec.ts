import { EEntryKind } from '@dltech/atlas-client/transcript'
import { describe, expect, test } from 'bun:test'

import { ENoticeTone } from '../notice-fields'
import { noticeRowOf } from '../notice-rows'
import { sampleEntryOf } from './entry-samples'

const text = '## Plan\n\n- Check **all** `orders`.'
const summary = { ...sampleEntryOf[EEntryKind.HistoryCompacted], text }

describe('summary notices', () => {
  test('places a manual summary in the expandable Markdown body', () => {
    expect(noticeRowOf({ entry: summary, at: undefined })).toMatchObject({
      title: 'Older context summarized',
      tone: ENoticeTone.Quiet,
      body: text,
      markdown: true,
    })
  })

  test('keeps the automatic label and renders the same body', () => {
    expect(noticeRowOf({ entry: { ...summary, automatic: true }, at: undefined })).toMatchObject({
      title: 'Older context summarized automatically',
      body: text,
      markdown: true,
    })
  })

  test('does not format reports or shell output that look like Markdown', () => {
    for (const entry of [
      { ...sampleEntryOf[EEntryKind.AgentReported], report: text },
      { ...sampleEntryOf[EEntryKind.BackgroundShellEnded], output: text },
    ]) {
      const row = noticeRowOf({ entry, at: undefined })
      expect(row?.body).toBe(text)
      expect(row?.markdown).toBeUndefined()
    }
  })
})
