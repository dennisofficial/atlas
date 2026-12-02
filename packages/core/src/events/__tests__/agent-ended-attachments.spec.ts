import { describe, expect, it } from 'bun:test'

import { EAttachmentStore, type Attachment } from '../../attachments/attachment'
import { EAgentStatus } from '../../agents/status'
import { toThreadId } from '../ids'
import { eventBodySchema } from '../schema'

const PDF: Attachment = {
  id: 'u1',
  name: 'spec.pdf',
  mediaType: 'application/pdf',
  size: 12,
  content: { store: EAttachmentStore.Upload, uploadId: 'u1', pathname: 'p' },
}

const ending = (attachments?: readonly Attachment[]) => ({
  type: 'agent-ended' as const,
  agentId: toThreadId('thread-child'),
  agentType: 'builder',
  intent: 'port the sidebar',
  status: EAgentStatus.Finished,
  prose: 'here is the spec',
  turns: 1,
  toolCalls: 0,
  ...(attachments === undefined ? {} : { attachments }),
})

describe('an agent ending carrying attachments', () => {
  it('round-trips through the schema', () => {
    const body = ending([PDF])

    expect(eventBodySchema.parse(JSON.parse(JSON.stringify(body)))).toEqual(body)
  })

  it('parses an ending with no attachments, as an older log wrote it', () => {
    const parsed = eventBodySchema.parse(ending())

    expect(parsed.type).toBe('agent-ended')
    expect('attachments' in parsed).toBe(false)
  })
})
