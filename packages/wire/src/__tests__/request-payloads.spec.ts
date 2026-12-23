import { describe, expect, it } from 'bun:test'

import { composerUploadDownloadInputSchema, composerUploadPreviewInputSchema } from '../index'
import { ESkillCatalogueOrigin, skillCatalogueReplySchema } from '../web/index'

describe('shared request payloads', () => {
  it('keeps skill hints, aliases and origin without requiring them', () => {
    const reply = {
      skills: [
        {
          name: 'review',
          summary: 'Review',
          argumentHint: '[pr]',
          aliases: ['rv'],
          origin: ESkillCatalogueOrigin.User,
        },
        { name: 'plain', summary: 'Plain' },
      ],
    }
    expect(skillCatalogueReplySchema.parse(reply)).toEqual(reply)
  })

  it('requires a nonempty thread id for a composer download', () => {
    const request = { threadId: 'thread-1', pathname: 'composer-uploads/a.txt' }
    expect(composerUploadDownloadInputSchema.safeParse(request).success).toBe(true)
    expect(composerUploadDownloadInputSchema.safeParse({ ...request, threadId: '' }).success).toBe(
      false,
    )
  })

  it('accepts an optional force download on a composer download', () => {
    const request = { threadId: 'thread-1', pathname: 'composer-uploads/a.txt' }
    expect(composerUploadDownloadInputSchema.safeParse(request).success).toBe(true)
    expect(
      composerUploadDownloadInputSchema.safeParse({ ...request, forceDownload: 'yes' }).success,
    ).toBe(false)
  })

  it('requires an upload id and a name for a composer preview', () => {
    const request = { uploadId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed', name: 'notes.md' }
    expect(composerUploadPreviewInputSchema.safeParse(request).success).toBe(true)
    expect(composerUploadPreviewInputSchema.safeParse({ ...request, name: '' }).success).toBe(false)
    expect(composerUploadPreviewInputSchema.safeParse({ name: 'notes.md' }).success).toBe(false)
  })
})
