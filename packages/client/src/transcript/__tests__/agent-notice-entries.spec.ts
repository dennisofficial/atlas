import { describe, expect, it } from 'bun:test'

import { EAgentStatus, EAttachmentStore, toThreadId, type Attachment } from '@dltech/atlas-core'

import { noticeEntriesOf } from '../notice-entries'
import { EEntryKind } from '../transcript-model'
import { log } from './fixture'

const SHOT: Attachment = {
  id: 'image-1',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 3,
  source: '/tmp/shot.png',
  content: { store: EAttachmentStore.Upload, uploadId: 'up-1', pathname: 'uploads/up-1' },
}

const REPORT: Attachment = {
  id: 'file-1',
  name: 'report.pdf',
  mediaType: 'application/pdf',
  size: 5,
  source: '/tmp/report.pdf',
  content: { store: EAttachmentStore.Upload, uploadId: 'up-2', pathname: 'uploads/up-2' },
}

const FILES_CHANGED = { count: 3, added: 42, removed: 7 }

const agentEnded = (over: {
  agentType: string
  attachments?: readonly Attachment[] | undefined
  filesChanged?: { count: number; added: number; removed: number } | undefined
}) => ({
  type: 'agent-ended' as const,
  agentId: toThreadId('thread-child'),
  agentType: over.agentType,
  intent: 'map the parser',
  status: EAgentStatus.Finished,
  prose: 'found two parsers',
  turns: 1,
  toolCalls: 2,
  ...(over.attachments === undefined ? {} : { attachments: over.attachments }),
  ...(over.filesChanged === undefined ? {} : { filesChanged: over.filesChanged }),
})

const agentReported = (over: { agentType: string }) => ({
  type: 'agent-reported' as const,
  agentId: toThreadId('thread-child'),
  agentType: over.agentType,
  intent: 'map the parser',
  prose: 'halfway there',
})

const entryOf = (draft: Parameters<typeof log>[0][number]) => {
  const entries = noticeEntriesOf(log([draft])[0]!)
  return entries?.[0]
}

describe('agent notice entries carry the agent type', () => {
  it('carries explore on an ended sub-agent entry and keeps its copy', () => {
    expect(entryOf(agentEnded({ agentType: 'explore' }))).toMatchObject({
      kind: EEntryKind.AgentEnded,
      agentType: 'explore',
      caption: 'From explore (map the parser)',
      report: 'found two parsers',
      text: 'Sub-agent map the parser finished after 1 turn and 2 tool calls',
    })
  })

  it('carries explore on a reported sub-agent entry and keeps its copy', () => {
    expect(entryOf(agentReported({ agentType: 'explore' }))).toMatchObject({
      kind: EEntryKind.AgentReported,
      agentType: 'explore',
      caption: 'From explore (map the parser)',
      report: 'halfway there',
      text: 'Sub-agent map the parser reported',
    })
  })

  it('carries teammate on an ended teammate entry', () => {
    expect(entryOf(agentEnded({ agentType: 'teammate' }))).toMatchObject({
      kind: EEntryKind.AgentEnded,
      agentType: 'teammate',
      caption: 'From map the parser',
    })
  })

  it('carries teammate on a reported teammate entry', () => {
    expect(entryOf(agentReported({ agentType: 'teammate' }))).toMatchObject({
      kind: EEntryKind.AgentReported,
      agentType: 'teammate',
      caption: 'From map the parser',
    })
  })

  it('keeps the durable attachments the child captured on its ending', () => {
    expect(
      entryOf(agentEnded({ agentType: 'explore', attachments: [SHOT, REPORT] })),
    ).toMatchObject({
      kind: EEntryKind.AgentEnded,
      report: 'found two parsers',
      attachments: [SHOT, REPORT],
    })
  })

  it('gives an ending without a capture no attachments', () => {
    expect(entryOf(agentEnded({ agentType: 'explore' }))).toMatchObject({ attachments: [] })
  })

  it('carries the files the sub-agent changed', () => {
    expect(
      entryOf(agentEnded({ agentType: 'builder', filesChanged: FILES_CHANGED })),
    ).toMatchObject({ kind: EEntryKind.AgentEnded, files: FILES_CHANGED })
  })

  it('leaves the files off an ending that changed none', () => {
    expect(entryOf(agentEnded({ agentType: 'explore' }))).not.toHaveProperty('files')
  })
})
