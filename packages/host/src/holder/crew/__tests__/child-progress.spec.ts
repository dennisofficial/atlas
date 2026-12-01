import { describe, expect, it } from 'bun:test'

import {
  EAttachmentStore,
  toEventId,
  toRunId,
  toThreadId,
  type Attachment,
  type Hash,
  type RecordEvent,
} from '@dltech/atlas-core'

import { progressOf } from '../child-progress'

const THREAD = toThreadId('thread-child')
const PREV = 'a'.repeat(64) as Hash

const IMAGE: Attachment = {
  id: 'image-1',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 3,
  source: '/tmp/shot.png',
  content: { store: EAttachmentStore.Upload, uploadId: 'up-1', pathname: 'uploads/up-1' },
}

const FILE: Attachment = {
  id: 'file-1',
  name: 'report.pdf',
  mediaType: 'application/pdf',
  size: 5,
  source: '/tmp/report.pdf',
  content: { store: EAttachmentStore.Upload, uploadId: 'up-2', pathname: 'uploads/up-2' },
}

type SaidRecord = Extract<RecordEvent, { type: 'assistant-said' }>

const assistant = (args: {
  seq: number
  text: string
  attachments?: readonly Attachment[] | undefined
}): SaidRecord => ({
  id: toEventId(`evt_${args.seq}`),
  seq: args.seq,
  threadId: THREAD,
  runId: toRunId('run-1'),
  depth: 0,
  at: '2026-11-08T20:00:00.000Z',
  epoch: 0,
  prevHash: PREV,
  type: 'assistant-said',
  parts: [{ type: 'text', text: args.text }],
  ...(args.attachments === undefined ? {} : { attachments: args.attachments }),
})

const FINAL = 'see ![shot](/tmp/shot.png) and [report](/tmp/report.pdf)'

describe('the progress a child ending reports', () => {
  it('keeps the final answer attachments from the checkpointed turn alone', () => {
    const progress = progressOf({
      events: [],
      lastAssistant: assistant({ seq: 4, text: FINAL, attachments: [IMAGE, FILE] }),
    })

    expect(progress.prose).toBe(FINAL)
    expect(progress.attachments).toEqual([IMAGE, FILE])
  })

  it('keeps the final answer attachments when the window still holds the turn', () => {
    const progress = progressOf({
      events: [assistant({ seq: 4, text: FINAL, attachments: [IMAGE, FILE] })],
    })

    expect(progress.prose).toBe(FINAL)
    expect(progress.attachments).toEqual([IMAGE, FILE])
  })

  it('drops the attachments of an earlier answer once a later answer has none', () => {
    const progress = progressOf({
      events: [
        assistant({ seq: 4, text: 'first ![shot](/tmp/shot.png)', attachments: [IMAGE] }),
        assistant({ seq: 6, text: 'done' }),
      ],
    })

    expect(progress.prose).toBe('done')
    expect(progress.attachments).toEqual([])
  })
})
