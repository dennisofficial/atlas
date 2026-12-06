import { describe, expect, it } from 'bun:test'

import { EAttachmentStore, type Attachment } from '../../../attachments/attachment'
import { toThreadId } from '../../../events/ids'
import { EUploadState, type UploadPlacement } from '../../../uploads/placement'
import type { Assembled } from '../../assembled'
import { contextFor, log } from '../../__tests__/log-fixture'
import { messagesFromEvents } from '../messages-from-events'

const empty: Assembled = { system: [], messages: [] }

const NOT_THE_OPERATOR = 'This message comes from another agent, not from the operator.'

const REPORT = {
  type: 'agent-reported' as const,
  agentId: toThreadId('brn_child'),
  agentType: 'builder',
  intent: 'port the sidebar',
  prose: 'here is the spec',
}

const PDF: Attachment = {
  id: 'u1',
  name: 'spec.pdf',
  mediaType: 'application/pdf',
  size: 12,
  content: { store: EAttachmentStore.Upload, uploadId: 'u1', pathname: 'p' },
}

const PNG: Attachment = {
  id: 'u2',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 8,
  content: { store: EAttachmentStore.Inline, data: 'iVBORw0KGgo=' },
  image: { width: 4, height: 3 },
}

const contentOf = (
  attachments: readonly Attachment[] | undefined,
  placements?: ReadonlyMap<string, UploadPlacement>,
) => {
  const base = contextFor({
    events: log([attachments === undefined ? REPORT : { ...REPORT, attachments }]),
  })
  const ctx = placements === undefined ? base : { ...base, uploads: placements }
  return messagesFromEvents()(empty, ctx).messages[0]?.message.content
}

describe('an agent report carrying a file', () => {
  it('names the upload at the path the sandbox placed it', () => {
    const content = contentOf(
      [PDF],
      new Map([['u1', { state: EUploadState.Ready, path: '/s/uploads/u1/spec.pdf' }]]),
    )

    expect(content).toHaveLength(2)
    expect(JSON.stringify(content)).toContain('The sender attached these files:')
    expect(JSON.stringify(content)).toContain('/s/uploads/u1/spec.pdf (12 B, application/pdf)')
  })

  it('keeps the sender provenance and never claims the operator sent the file', () => {
    const content = contentOf(
      [PDF],
      new Map([['u1', { state: EUploadState.Ready, path: '/s/uploads/u1/spec.pdf' }]]),
    )
    const first = content?.[0]
    const text = first !== undefined && 'text' in first ? first.text : ''

    expect(text).toContain('Sub-agent brn_child builder "port the sidebar" reported:')
    expect(text).toContain(NOT_THE_OPERATOR)
    expect(JSON.stringify(content)).not.toContain('The operator attached these files')
  })

  it('delivers a sent picture as an image part', () => {
    expect(contentOf([PNG])?.[1]).toEqual({
      type: 'image',
      bytes: { kind: 'inline', data: 'iVBORw0KGgo=' },
      mediaType: 'image/png',
      source: 'shot.png',
      width: 4,
      height: 3,
    })
    expect(contentOf([PNG])).toHaveLength(2)
  })

  it('marks an uploaded picture it shows as needing no read', () => {
    const upload: Attachment = {
      ...PNG,
      content: {
        store: EAttachmentStore.Upload,
        uploadId: 'u2',
        pathname: 'p',
        inline: 'iVBORw0KGgo=',
      },
    }
    const content = contentOf(
      [upload],
      new Map([['u2', { state: EUploadState.Ready, path: '/s/uploads/u2/shot.png' }]]),
    )

    expect(JSON.stringify(content)).toContain(
      '/s/uploads/u2/shot.png (8 B, image/png), shown in this message, so there is no need to read it',
    )
  })

  it('renders the one plain notice when a report carries no attachments', () => {
    const content = contentOf(undefined)

    expect(content).toHaveLength(1)
    expect(JSON.stringify(content)).toContain('reported:')
    expect(JSON.stringify(content)).not.toContain('attached these files')
  })
})
