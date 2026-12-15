import { describe, expect, it } from 'bun:test'

import {
  attachmentWireSchema,
  composerDraftPutInputSchema,
  MAX_ATTACHMENTS,
  MAX_IMAGE_DATA_CHARS,
  threadMessageRequestSchema,
} from '../index'

const UPLOAD_ID = '6f1c1d0e-8a58-4a5c-9d49-0d6c1d7f0a01'
const base = { id: 'a', name: 'a.png', mediaType: 'image/png', size: 3 }

const inline = { ...base, content: { store: 'inline' as const, data: 'aGk=' } }
const upload = {
  ...base,
  id: UPLOAD_ID,
  content: {
    store: 'upload' as const,
    uploadId: UPLOAD_ID,
    pathname: 'u/a.png',
    inline: 'aGk=',
  },
}
const media = {
  ...base,
  content: { store: 'media' as const, hash: 'a'.repeat(64) },
  image: { width: 1, height: 2 },
}

describe('attachmentWireSchema', () => {
  it('round-trips each store', () => {
    for (const entry of [inline, upload, media]) {
      expect(attachmentWireSchema.parse(entry)).toEqual(entry)
    }
  })

  it('refuses inline data over the cap', () => {
    const big = {
      ...inline,
      content: { store: 'inline', data: 'a'.repeat(MAX_IMAGE_DATA_CHARS + 1) },
    }
    expect(attachmentWireSchema.safeParse(big).success).toBe(false)
  })

  it('carries a size over two gibibytes', () => {
    const big = { ...upload, size: 2 ** 31 + 1 }
    expect(attachmentWireSchema.parse(big).size).toBe(2 ** 31 + 1)
  })
})

describe('a composer draft with an uploaded file', () => {
  it('carries a size over two gibibytes', () => {
    const parsed = composerDraftPutInputSchema.parse({
      scope: 'new',
      text: 'see file',
      uploads: [
        {
          uploadId: UPLOAD_ID,
          pathname: 'composer-uploads/u/a/huge.bin',
          name: 'huge.bin',
          size: 2 ** 31 + 1,
          mediaType: 'application/octet-stream',
        },
      ],
    })
    expect(parsed.uploads[0]?.size).toBe(2 ** 31 + 1)
  })
})

describe('a thread message with attachments', () => {
  it('carries attachments next to the legacy fields', () => {
    const parsed = threadMessageRequestSchema.parse({
      sendId: 's',
      text: 'hi',
      attachments: [inline, upload],
    })
    expect(parsed.attachments).toHaveLength(2)
  })

  it('still parses a legacy payload', () => {
    const legacy = {
      sendId: 's',
      text: 'hi',
      images: [{ path: 'a.png', mediaType: 'image/png', data: 'aGk=' }],
      uploads: [
        {
          uploadId: UPLOAD_ID,
          pathname: 'p',
          name: 'a.png',
          size: 1,
          mediaType: 'image/png',
        },
      ],
    }
    expect(threadMessageRequestSchema.safeParse(legacy).success).toBe(true)
  })

  it('caps the attachment count', () => {
    const many = Array.from({ length: MAX_ATTACHMENTS + 1 }, () => inline)
    expect(
      threadMessageRequestSchema.safeParse({
        sendId: 's',
        text: 'x',
        attachments: many,
      }).success,
    ).toBe(false)
  })
})
