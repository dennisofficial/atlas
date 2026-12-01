import { describe, expect, it } from 'bun:test'

import {
  EAgentStatus,
  EAttachmentStore,
  EKilledBy,
  toThreadId,
  type Event,
  type EventDraft,
} from '@dltech/atlas-core'

import { durableEntries } from '../durable-entries'
import { EEntryKind } from '../transcript-model'
import { log } from './fixture'

const child = toThreadId('thread-child')

const ended = (over: Record<string, unknown> = {}): EventDraft => ({
  type: 'agent-ended',
  agentId: child,
  agentType: 'explore',
  intent: 'audit',
  status: EAgentStatus.Finished,
  prose: 'found three issues',
  turns: 1,
  toolCalls: 2,
  ...over,
})

const reported = (over: Record<string, unknown> = {}): EventDraft => ({
  type: 'agent-reported',
  agentId: child,
  agentType: 'explore',
  intent: 'audit',
  prose: 'found three issues',
  ...over,
})

const kindsOf = (events: readonly Event[]) => durableEntries({ events }).map((entry) => entry.kind)

const patch = {
  id: 'up_1',
  name: 'diff.patch',
  mediaType: 'text/x-diff',
  size: 240,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'a/diff.patch' },
} as const

describe('one answer per finished agent', () => {
  it('renders the done report alone when the ending repeats it', () => {
    expect(kindsOf(log([ended(), reported()]))).toEqual([EEntryKind.AgentReported])
  })

  it('renders the ending when it says something the report does not', () => {
    expect(kindsOf(log([ended({ prose: 'found four issues' }), reported()]))).toEqual([
      EEntryKind.AgentEnded,
      EEntryKind.AgentReported,
    ])
  })

  it('keeps a failed ending beside a report that shares its words', () => {
    const failed = ended({ status: EAgentStatus.Failed, failureCause: 'boom' })
    expect(kindsOf(log([failed, reported()]))).toEqual([
      EEntryKind.AgentEnded,
      EEntryKind.AgentReported,
    ])
  })

  it('keeps a report that says something the ending does not', () => {
    expect(kindsOf(log([ended(), reported({ prose: 'a note first' })]))).toEqual([
      EEntryKind.AgentEnded,
      EEntryKind.AgentReported,
    ])
  })

  it('keeps the files a report came with, and an empty list when it came with none', () => {
    const reportedEntries = durableEntries({ events: log([reported({ attachments: [patch] })]) })
    expect(reportedEntries).toMatchObject([
      {
        kind: EEntryKind.AgentReported,
        attachments: [{ name: 'diff.patch', mediaType: 'text/x-diff' }],
      },
    ])
    expect(durableEntries({ events: log([reported()]) })).toMatchObject([
      { kind: EEntryKind.AgentReported, attachments: [] },
    ])
  })

  it('renders one ending for an agent whose ending was posted again on every failed wake', () => {
    const stopped = { status: EAgentStatus.Stopped, killedBy: EKilledBy.SessionEnd, prose: '' }
    expect(kindsOf(log([ended(stopped), ended(stopped), ended({ prose: 'fixed' })]))).toEqual([
      EEntryKind.AgentEnded,
    ])
  })
})
