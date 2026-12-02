import { describe, expect, it } from 'bun:test'

import { ESessionDisplay } from '@dltech/atlas-client/stream'

import { EWorkKind, type ISessionEntry } from '../session-groups'
import { sessionInfoOf } from '../session-info-model'

const NOW = Date.parse('2026-12-02T12:00:00.000Z')
const hoursAgo = (hours: number): string => new Date(NOW - hours * 3_600_000).toISOString()

const entryOf = (overrides: Partial<ISessionEntry> = {}): ISessionEntry => ({
  id: 'ses_1',
  name: 'Fix login',
  title: 'Fix login',
  projectName: 'atlas',
  createdAt: hoursAgo(3),
  updatedAt: hoursAgo(0.1),
  archivedAt: null,
  status: ESessionDisplay.Working,
  unread: false,
  routine: false,
  model: 'anthropic/claude-opus-5-5',
  branch: 'dennis/fix-login',
  work: { kind: EWorkKind.Branch, branch: 'dennis/fix-login' },
  children: [],
  ...overrides,
})

describe('sessionInfoOf', () => {
  it('describes the session as web row details do', () => {
    expect(sessionInfoOf({ entry: entryOf(), now: NOW })).toEqual({
      title: 'Fix login',
      timeline: 'Created 3h ago, updated 6m ago',
      status: 'Working',
      model: 'anthropic/claude-opus-5-5',
      project: 'atlas',
      branch: 'dennis/fix-login',
    })
  })

  it('names a session with no status Idle and one with no model or branch by its defaults', () => {
    const info = sessionInfoOf({
      entry: entryOf({ status: undefined, model: null, branch: null }),
      now: NOW,
    })
    expect(info.status).toBe('Idle')
    expect(info.model).toBe('Unknown')
    expect(info.branch).toBe('No branch yet')
  })
})
