import { describe, expect, it } from 'bun:test'

import { EAttachmentStore, type Attachment } from '../../attachments/attachment'
import { toThreadId } from '../ids'
import { eventBodySchema } from '../schema'

const PDF: Attachment = {
  id: 'u1',
  name: 'spec.pdf',
  mediaType: 'application/pdf',
  size: 12,
  content: { store: EAttachmentStore.Upload, uploadId: 'u1', pathname: 'p' },
}

const report = (attachments?: readonly Attachment[]) => ({
  type: 'agent-reported' as const,
  agentId: toThreadId('thread-child'),
  agentType: 'builder',
  intent: 'port the sidebar',
  prose: 'here is the spec',
  ...(attachments === undefined ? {} : { attachments }),
})

describe('an agent report carrying attachments', () => {
  it('round-trips through the schema', () => {
    const body = report([PDF])

    expect(eventBodySchema.parse(JSON.parse(JSON.stringify(body)))).toEqual(body)
  })

  it('parses a report with no attachments, as an older log wrote it', () => {
    const parsed = eventBodySchema.parse(report())

    expect(parsed.type).toBe('agent-reported')
    expect('attachments' in parsed).toBe(false)
  })
})
