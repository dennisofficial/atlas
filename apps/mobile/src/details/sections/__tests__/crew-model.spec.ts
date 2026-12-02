import { describe, expect, it } from 'bun:test'
import { EAgentStatus } from '@dltech/atlas-core'
import type { CrewRow } from '@dltech/atlas-plugin-crew/client'

import {
  activeCrewCountOf,
  agentHrefOf,
  crewGlyphOf,
  crewRowViewOf,
  ECrewGlyph,
} from '../crew-model'

const row = (overrides: Partial<CrewRow> = {}): CrewRow => ({
  agentId: 'agent_1',
  agentType: 'explore',
  intent: 'Find the router',
  status: EAgentStatus.Running,
  turns: 1,
  toolCalls: 2,
  startedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
})

describe('crewGlyphOf', () => {
  it('maps each status to a glyph', () => {
    expect(crewGlyphOf(EAgentStatus.Running)).toBe(ECrewGlyph.Working)
    expect(crewGlyphOf(EAgentStatus.WaitingForModel)).toBe(ECrewGlyph.NeedsAttention)
    expect(crewGlyphOf(EAgentStatus.Blocked)).toBe(ECrewGlyph.NeedsAttention)
    expect(crewGlyphOf(EAgentStatus.Failed)).toBe(ECrewGlyph.Failed)
    expect(crewGlyphOf(EAgentStatus.Finished)).toBe(ECrewGlyph.Settled)
    expect(crewGlyphOf(EAgentStatus.Stopped)).toBe(ECrewGlyph.Settled)
    expect(crewGlyphOf(EAgentStatus.Paused)).toBe(ECrewGlyph.Settled)
  })
})

describe('crewRowViewOf', () => {
  it('shows the type, the intent and the running time', () => {
    const view = crewRowViewOf({ row: row(), now: Date.parse('2026-12-01T10:00:45.000Z') })
    expect(view).toMatchObject({
      key: 'agent_1',
      title: 'explore',
      meta: 'Find the router',
      elapsed: '45s',
      glyph: ECrewGlyph.Working,
    })
  })

  it('carries the cause of a failed agent', () => {
    const view = crewRowViewOf({
      row: row({ status: EAgentStatus.Failed, failureCause: 'provider returned 402' }),
      now: Date.parse('2026-12-01T10:00:45.000Z'),
    })
    expect(view.failure).toBe('provider returned 402')
    expect(crewRowViewOf({ row: row(), now: 0 }).failure).toBeUndefined()
  })

  it('stops the clock at the end time', () => {
    const view = crewRowViewOf({
      row: row({ status: EAgentStatus.Finished, endedAt: '2026-12-01T10:02:00.000Z' }),
      now: Date.parse('2026-12-01T12:00:00.000Z'),
    })
    expect(view.elapsed).toBe('2m 0s')
  })
})

describe('activeCrewCountOf', () => {
  it('counts the agents still working', () => {
    const rows = [
      row(),
      row({ agentId: 'b', status: EAgentStatus.Finished }),
      row({ agentId: 'c' }),
    ]
    expect(activeCrewCountOf(rows)).toBe(2)
  })
})

describe('agentHrefOf', () => {
  it('points at the agent screen of the session', () => {
    expect(agentHrefOf({ agentId: 'agent_1', sessionId: 'ses_1' })).toEqual({
      pathname: '/agents/[agentId]',
      params: { agentId: 'agent_1', sessionId: 'ses_1' },
    })
  })

  it('hands ids to the router unescaped', () => {
    expect(agentHrefOf({ agentId: 'agent/1?a', sessionId: 'ses_1&b=c' })).toEqual({
      pathname: '/agents/[agentId]',
      params: { agentId: 'agent/1?a', sessionId: 'ses_1&b=c' },
    })
  })
})
