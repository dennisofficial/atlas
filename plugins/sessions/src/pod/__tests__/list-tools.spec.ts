import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '@dltech/atlas-core'

import { ATLAS, briefOf, fakeSessions, invoke, rig, textOf } from './sessions-rig'

describe('list_teammates', () => {
  it('lists only the caller’s nested teammates with their status', async () => {
    const teammates = [
      briefOf({ sessionId: 'p1', title: 'one', status: { state: ESessionStatus.Thinking } }),
      briefOf({
        sessionId: 'p2',
        title: null,
        archivedAt: '2026-11-09T10:00:00.000Z',
        status: { state: ESessionStatus.Idle },
      }),
    ]
    const sessions = fakeSessions({ teammateBriefs: teammates })
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({ ctx, name: 'list_teammates', input: {} })
    expect(sessions.calls).toEqual([{ method: 'teammates', args: {} }])
    expect(outcome.ok && outcome.output).toEqual({ teammates })
    const text = textOf(outcome)
    expect(text).toContain('p1  one  working')
    expect(text).toContain('p2  untitled  archived 2026-11-09T10:00:00.000Z')
    expect(text).not.toContain('current')
  })

  it('says so when the caller has no teammates', async () => {
    const sessions = fakeSessions()
    const { ctx } = rig(sessions.port)
    expect(textOf(await invoke({ ctx, name: 'list_teammates', input: {} }))).toBe(
      'This session has no teammates.',
    )
  })
})

describe('list_sessions', () => {
  it('lists this project’s sessions with status, spawner and the current one marked', async () => {
    const briefs = [
      briefOf({ sessionId: 's0', title: 'the main one', spawnedBy: null, current: true }),
      briefOf({ sessionId: 'p1', title: 'one', status: { state: ESessionStatus.Thinking } }),
      briefOf({
        sessionId: 'p2',
        title: null,
        nested: false,
        status: { state: ESessionStatus.Failed, reason: 'the sandbox did not boot' },
      }),
      briefOf({ sessionId: 'p3', title: 'three', archivedAt: '2026-11-09T10:00:00.000Z' }),
    ]
    const sessions = fakeSessions({ briefs })
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({
      ctx,
      name: 'list_sessions',
      input: { includeArchived: true },
    })
    expect(sessions.calls).toEqual([
      { method: 'list', args: { allProjects: false, includeArchived: true } },
    ])
    expect(outcome.ok && outcome.output).toEqual({ project: ATLAS, sessions: briefs })
    expect(textOf(outcome)).toBe(
      [
        'Sessions of project atlas, newest first, teammates under their spawner:',
        's0  the main one  idle  current',
        'p1  one  working  teammate of s1',
        'p2  untitled  failed: the sandbox did not boot  spawned by s1',
        'p3  three  archived 2026-11-09T10:00:00.000Z  teammate of s1',
        '',
        'Pass allProjects: true to list the sessions of every project.',
      ].join('\n'),
    )
  })

  it('nests each teammate under its spawner, deepest last', async () => {
    const briefs = [
      briefOf({ sessionId: 't2', title: 'grandchild', spawnedBy: 't1' }),
      briefOf({ sessionId: 'f1', title: 'flat', spawnedBy: 's0', nested: false }),
      briefOf({ sessionId: 't1', title: 'child', spawnedBy: 's0', current: true }),
      briefOf({ sessionId: 'x1', title: 'orphan', spawnedBy: 'gone' }),
      briefOf({ sessionId: 's0', title: 'lead', spawnedBy: null }),
    ]
    const { ctx } = rig(fakeSessions({ briefs }).port)
    expect(textOf(await invoke({ ctx, name: 'list_sessions', input: {} }))).toBe(
      [
        'Sessions of project atlas, newest first, teammates under their spawner:',
        'f1  flat  idle  spawned by s0',
        'x1  orphan  idle  teammate of gone',
        's0  lead  idle',
        '  └ t1  child  idle  current',
        '    └ t2  grandchild  idle',
        '',
        'Pass allProjects: true to list the sessions of every project.',
        'Pass includeArchived: true to list archived sessions too.',
      ].join('\n'),
    )
  })

  it('groups every project’s sessions by project when asked', async () => {
    const compNeo = { projectId: 'proj-2', name: 'comp-neo' }
    const briefs = [
      briefOf({ sessionId: 'c1', title: 'launch', project: compNeo, spawnedBy: null }),
      briefOf({ sessionId: 's0', title: 'here', spawnedBy: null, current: true }),
      briefOf({ sessionId: 'h1', title: 'home', project: null, spawnedBy: null }),
      briefOf({ sessionId: 'c2', title: 'nameless', project: { projectId: 'proj-3', name: null } }),
    ]
    const empty = { projectId: 'proj-4', name: 'dennis-eos' }
    const sessions = fakeSessions({ briefs, projects: [ATLAS, compNeo, empty] })
    const { ctx } = rig(sessions.port)
    const outcome = await invoke({ ctx, name: 'list_sessions', input: { allProjects: true } })
    expect(sessions.calls).toEqual([
      { method: 'list', args: { allProjects: true, includeArchived: false } },
    ])
    expect(textOf(outcome)).toBe(
      [
        'Sessions of every project, newest first, grouped by project, teammates under their spawner:',
        '',
        'Project comp-neo (proj-2)',
        'c1  launch  idle',
        '',
        'Project atlas (proj-1)  this project',
        's0  here  idle  current',
        '',
        'No project',
        'h1  home  idle',
        '',
        'Project proj-3',
        'c2  nameless  idle  teammate of s1',
        '',
        'Project dennis-eos (proj-4)',
        'no sessions',
        '',
        'Pass includeArchived: true to list archived sessions too.',
      ].join('\n'),
    )
  })

  it('groups by project when this session has no project', async () => {
    const briefs = [briefOf({ sessionId: 's0', project: null, spawnedBy: null, current: true })]
    const { ctx } = rig(fakeSessions({ briefs, project: null }).port)
    const text = textOf(await invoke({ ctx, name: 'list_sessions', input: {} }))
    expect(text).toBe(
      [
        'Sessions of every project, newest first, grouped by project, teammates under their spawner:',
        '',
        'No project',
        's0  one  idle  current',
        '',
        'Pass includeArchived: true to list archived sessions too.',
      ].join('\n'),
    )
  })

  it('says so when the operator has no sessions', async () => {
    const { ctx } = rig(fakeSessions({ project: null }).port)
    const outcome = await invoke({
      ctx,
      name: 'list_sessions',
      input: { allProjects: true, includeArchived: true },
    })
    expect(textOf(outcome)).toBe('The operator has no sessions.')
  })
})
