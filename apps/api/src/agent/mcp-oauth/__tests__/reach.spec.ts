import { EDefinitionOrigin } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { sessionsReachedBy, sessionsToNotifyOf, type HeldSessionServer } from '../reach'

const seen = (
  sessionId: string,
  serverId: string,
  layer: EDefinitionOrigin,
): HeldSessionServer => ({
  sessionId,
  serverId,
  layer,
})

describe('the sessions an mcp sign-in reaches', () => {
  it('reaches a session whose only same-named server is the one signed in', () => {
    const candidates = [seen('s1', 'user-vercel', EDefinitionOrigin.User)]

    expect(sessionsReachedBy({ serverId: 'user-vercel', candidates })).toEqual(['s1'])
  })

  it('skips a session where a project server of the same name shadows a user server', () => {
    const candidates = [
      seen('s1', 'user-vercel', EDefinitionOrigin.User),
      seen('s1', 'project-vercel', EDefinitionOrigin.Project),
      seen('s2', 'user-vercel', EDefinitionOrigin.User),
    ]

    expect(sessionsReachedBy({ serverId: 'user-vercel', candidates })).toEqual(['s2'])
    expect(sessionsReachedBy({ serverId: 'project-vercel', candidates })).toEqual(['s1'])
  })

  it('lets a group server win over a user server and lose to a project server', () => {
    const candidates = [
      seen('s1', 'user-x', EDefinitionOrigin.User),
      seen('s1', 'group-x', EDefinitionOrigin.Group),
      seen('s2', 'group-x', EDefinitionOrigin.Group),
      seen('s2', 'project-x', EDefinitionOrigin.Project),
    ]

    expect(sessionsReachedBy({ serverId: 'group-x', candidates })).toEqual(['s1'])
  })

  it('reaches nobody when no held session sees the server', () => {
    expect(sessionsReachedBy({ serverId: 'user-vercel', candidates: [] })).toEqual([])
  })
})

describe('the sessions an mcp grant notifies', () => {
  it('adds the session that started the sign-in once', () => {
    expect(sessionsToNotifyOf({ started: 's1', reached: ['s1', 's2'] })).toEqual(['s1', 's2'])
  })

  it('notifies only the reached sessions for a settings sign-in', () => {
    expect(sessionsToNotifyOf({ started: undefined, reached: ['s2'] })).toEqual(['s2'])
  })
})
