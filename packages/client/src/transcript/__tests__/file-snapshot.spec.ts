import { describe, expect, it } from 'bun:test'
import type { Attachment } from '@dltech/atlas-core'
import {
  fileSnapshotOf,
  needsTranscriptUrl,
  snapshotFromSearch,
  snapshotHrefOf,
} from '../file-snapshot'

const uploadId = 'e5c4cb77-a0e6-59f1-a85b-2dcbf9bf02ea'
const name = 'plan + résumé #2.md'
const source = `$ATLAS_CONTEXT_DIR/artifacts/${name}`
const attachment: Attachment = {
  id: uploadId,
  content: { store: 'upload', pathname: 'composer-uploads/owner/id/plan.md', uploadId },
  reference: true,
  source,
  size: 120,
  mediaType: 'text/markdown',
  name,
}

describe('transcript file snapshots', () => {
  it('round-trips the saved version and live source without a storage URL', () => {
    const snapshot = fileSnapshotOf({ attachment, allowLive: true })
    if (!snapshot) throw new Error('expected snapshot')
    const url = new URL(snapshotHrefOf({ sessionId: 'ses_1', snapshot }))
    expect(url.origin + url.pathname).toBe('https://byatlas.io/sessions/ses_1')
    expect(url.href).not.toContain('composer-uploads')
    expect(snapshotFromSearch(url.searchParams)).toEqual({ uploadId, name, source })
  })

  it('keeps a detached capture independent of the receiving session filesystem', () => {
    const snapshot = fileSnapshotOf({ attachment, allowLive: false })
    if (!snapshot) throw new Error('expected snapshot')
    expect(snapshot).toEqual({ uploadId, name })
    const url = new URL(snapshotHrefOf({ sessionId: 'ses_1', snapshot }))
    expect(url.searchParams.has('source')).toBe(false)
    expect(snapshotFromSearch(url.searchParams)).toEqual(snapshot)
  })

  it('leaves inline images and unrelated uploads alone', () => {
    const media: Attachment = { ...attachment, content: { store: 'media', hash: 'abc' } }
    expect(fileSnapshotOf({ attachment: media, allowLive: true })).toBeUndefined()
    expect(
      fileSnapshotOf({ attachment: { ...attachment, source: undefined }, allowLive: true }),
    ).toBeUndefined()
  })

  it('signs a url for a captured video, which plays in place, and not for a file link', () => {
    expect(needsTranscriptUrl({ ...attachment, mediaType: 'video/mp4' })).toBe(true)
    expect(needsTranscriptUrl(attachment)).toBe(false)
  })

  it('ignores incomplete or malformed snapshot links', () => {
    for (const query of [
      '',
      `snapshot=${uploadId}`,
      `snapshot=${uploadId}&name=../plan.md`,
      'snapshot=no&name=plan.md',
    ]) {
      expect(snapshotFromSearch(new URLSearchParams(query))).toBeUndefined()
    }
  })
})
