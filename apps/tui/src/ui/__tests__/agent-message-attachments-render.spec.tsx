import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'
import React from 'react'

import type { AgentReportedEntry, AgentSaidEntry } from '@dltech/atlas-client/transcript'
import { EAuthor, EEntryKind } from '../../store'
import { EntryView } from '../components/entry-view'
import { teardown } from '../markdown/__tests__/harness'

const WIDE = { width: 120, height: 30 }

const log: Attachment = {
  id: 'up_1',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 24,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'a/build.log' },
}

const said = (over: Partial<AgentSaidEntry> = {}): AgentSaidEntry => ({
  kind: EEntryKind.AgentSaid,
  author: EAuthor.Model,
  key: 'a1',
  text: 'A message from another session',
  sender: 'session ses_peer',
  senderSessionId: 'ses_peer',
  attachments: [],
  ...over,
})

const reported = (over: Partial<AgentReportedEntry> = {}): AgentReportedEntry => ({
  kind: EEntryKind.AgentReported,
  author: EAuthor.Model,
  key: 'r1',
  text: 'Sub-agent explore reported',
  caption: 'From explore (audit the vault)',
  agentId: 'thread-child',
  agentType: 'explore',
  report: 'found three issues',
  attachments: [],
  ...over,
})

async function shown(node: React.ReactNode): Promise<string> {
  const setup = await testRender(<box flexDirection="column">{node}</box>, WIDE)
  try {
    await setup.flush()
    return setup.captureCharFrame()
  } finally {
    await teardown(setup)
  }
}

describe('files an agent sent that reached the operator', () => {
  it('names them under a message from another session', async () => {
    const frame = await shown(
      <EntryView entry={said({ attachments: [log] })} width={110} expanded />,
    )

    expect(frame).toContain('build.log')
  })

  it('names them under a sub-agent report without hiding the report', async () => {
    const frame = await shown(<EntryView entry={reported({ attachments: [log] })} width={110} />)

    expect(frame).toContain('build.log')
    expect(frame).toContain('found three issues')
  })
})
