import { describe, expect, it } from 'bun:test'

import { EAgentStatus, toThreadId } from '@dltech/atlas-core'

import { noticeEntriesOf } from '../notice-entries'
import { EEntryKind } from '../transcript-model'
import { log } from './fixture'

const agentEnded = (over: { agentType: string }) => ({
  type: 'agent-ended' as const,
  agentId: toThreadId('thread-child'),
  agentType: over.agentType,
  intent: 'map the parser',
  status: EAgentStatus.Finished,
  prose: 'found two parsers',
  turns: 1,
  toolCalls: 2,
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
})
