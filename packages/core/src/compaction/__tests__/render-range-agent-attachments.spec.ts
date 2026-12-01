import { describe, expect, it } from 'bun:test'

import { EAttachmentStore, type Attachment } from '../../attachments/attachment'
import { toThreadId } from '../../events/ids'
import { transcriptOfRange } from '../render-range'
import { eventsFrom } from './fixture'

const SPEC: Attachment = {
  id: 'u1',
  name: 'spec.pdf',
  mediaType: 'application/pdf',
  size: 12,
  source: '/w/spec.pdf',
  content: { store: EAttachmentStore.Inline, data: 'cGRm' },
}

const report = (attachments?: readonly Attachment[]) => ({
  type: 'agent-reported' as const,
  agentId: toThreadId('thread-child'),
  agentType: 'builder',
  intent: 'wire the disposition table',
  prose: 'halfway through the rewiring',
  ...(attachments === undefined ? {} : { attachments }),
})

describe('an agent report in a compacted transcript', () => {
  it('names the files it sent, so compacting does not erase them', () => {
    const events = eventsFrom([report([SPEC])])

    expect(transcriptOfRange({ events, throughSeq: 1 })).toBe(
      'Sub-agent thread-child (builder "wire the disposition table") reported: halfway through the rewiring (attached: /w/spec.pdf)',
    )
  })

  it('leaves a report without attachments as it was', () => {
    const events = eventsFrom([report()])

    expect(transcriptOfRange({ events, throughSeq: 1 })).toBe(
      'Sub-agent thread-child (builder "wire the disposition table") reported: halfway through the rewiring',
    )
  })
})
