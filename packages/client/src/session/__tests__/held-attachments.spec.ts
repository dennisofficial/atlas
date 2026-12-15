import { describe, expect, it } from 'bun:test'

import { MAX_MESSAGE_UPLOADS, SINGLE_PUT_BYTES } from '@dltech/atlas-core'

import {
  EAttachmentStatus,
  hasFailed,
  isUploading,
  planAttach,
  readyAttachments,
  REMOVE_FAILED_FILES,
  TOO_MANY_FILES,
  uploadFailedNotice,
  withFailed,
  withProgress,
  withoutAttachment,
  type HeldStatus,
} from '../held-attachments'

const sized = (name: string, size = 1024) => ({ name, size })

const held = (id: string, status: EAttachmentStatus = EAttachmentStatus.Uploading): HeldStatus => ({
  id,
  status,
  progress: 0,
})

describe('planAttach', () => {
  it('accepts every file while the message has room', () => {
    const plan = planAttach({ files: [sized('a.jpg'), sized('b.jpg')], held: 0 })
    expect(plan.accepted.map((file) => file.name)).toEqual(['a.jpg', 'b.jpg'])
    expect(plan.droppedOverflow).toBe(false)
  })

  it('accepts a file larger than the old 100 MB single-PUT cap', () => {
    const plan = planAttach({ files: [sized('clip.mov', SINGLE_PUT_BYTES * 3)], held: 0 })
    expect(plan.accepted.map((file) => file.name)).toEqual(['clip.mov'])
    expect(plan.droppedOverflow).toBe(false)
  })

  it('drops overflow once the message is full', () => {
    const files = Array.from({ length: 3 }, (_, index) => sized(`f${index}.jpg`))
    const plan = planAttach({ files, held: MAX_MESSAGE_UPLOADS - 2 })
    expect(plan.accepted.map((file) => file.name)).toEqual(['f0.jpg', 'f1.jpg'])
    expect(plan.droppedOverflow).toBe(true)
  })

  it('accepts nothing when the message is already full', () => {
    const plan = planAttach({ files: [sized('a.jpg')], held: MAX_MESSAGE_UPLOADS })
    expect(plan.accepted).toEqual([])
    expect(plan.droppedOverflow).toBe(true)
  })
})

describe('held status', () => {
  it('tracks progress only while uploading', () => {
    const uploading = withProgress({ held: [held('one')], id: 'one', progress: 0.4 })
    expect(uploading[0]?.progress).toBe(0.4)
    const late = withProgress({
      held: [held('one', EAttachmentStatus.Ready)],
      id: 'one',
      progress: 0.6,
    })
    expect(late[0]?.progress).toBe(0)
  })

  it('fails one attachment only', () => {
    const failed = withFailed({ held: [held('a'), held('b')], id: 'a' })
    expect(failed[0]?.status).toBe(EAttachmentStatus.Failed)
    expect(failed[1]?.status).toBe(EAttachmentStatus.Uploading)
  })

  it('reports uploading and failed', () => {
    expect(isUploading([held('one')])).toBe(true)
    expect(isUploading([held('one', EAttachmentStatus.Ready)])).toBe(false)
    expect(hasFailed([held('one', EAttachmentStatus.Failed)])).toBe(true)
    expect(hasFailed([held('one')])).toBe(false)
  })

  it('removes by id and keeps the rest', () => {
    expect(withoutAttachment({ held: [held('a'), held('b')], id: 'a' }).map((e) => e.id)).toEqual([
      'b',
    ])
  })

  it('returns only the ready attachments', () => {
    expect(
      readyAttachments([
        held('a'),
        held('b', EAttachmentStatus.Ready),
        held('c', EAttachmentStatus.Failed),
      ]).map((entry) => entry.id),
    ).toEqual(['b'])
  })
})

describe('notices', () => {
  it('names the message file count', () => {
    expect(TOO_MANY_FILES).toBe(`Up to ${MAX_MESSAGE_UPLOADS} files`)
    expect(REMOVE_FAILED_FILES).toBe('Remove failed files first')
  })

  it('names the file that failed', () => {
    expect(uploadFailedNotice('notes.pdf')).toBe("Couldn't upload notes.pdf")
  })
})
