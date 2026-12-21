import { NO_PROJECT_NAME } from '@dltech/atlas-client/stream'
import { describe, expect, it } from 'bun:test'

import { partitionSessions } from '../session-groups'
import { entriesOf, hoursAgo, projects, summaryOf } from './session-summary-fixtures'

describe('partitionSessions', () => {
  it('orders projects as the API lists them and sessions oldest-created first', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'late', createdAt: hoursAgo(5) }),
        summaryOf({ sessionId: 'early', createdAt: hoursAgo(50) }),
        summaryOf({ sessionId: 'neo', projectId: 'neo' }),
      ],
    })
    expect(partition.groups.map((group) => group.name)).toEqual(['comp-neo', 'atlas'])
    expect(partition.groups[1]?.sessions.map((session) => session.id)).toEqual(['early', 'late'])
    expect(partition.groups[0]?.sessions.map((session) => session.id)).toEqual(['neo'])
    expect(partition.groups[1]?.photoUrl).toBe('https://photos.test/atlas.webp')
  })

  it('hides a project with no active sessions, however new or recently archived', () => {
    const partition = partitionSessions({
      projects: [
        ...projects,
        {
          id: 'fresh',
          name: 'fresh',
          createdAt: hoursAgo(1),
          photoUrl: null,
          repo: null,
          additionalRepos: [],
        },
      ],
      sessions: [summaryOf({ sessionId: 'done', projectId: 'neo', archivedAt: hoursAgo(0.1) })],
    })
    expect(partition.groups).toEqual([])
    expect(partition.archived.map((group) => group.name)).toEqual(['comp-neo'])
  })

  it('shows an old project while it holds an active session', () => {
    const partition = partitionSessions({
      projects,
      sessions: [summaryOf({ sessionId: 'moved', projectId: 'rcp' })],
    })
    expect(partition.groups.map((group) => group.name)).toEqual(['RCP'])
  })

  it('carries the project repository and its additional repositories on the group', () => {
    const partition = partitionSessions({ projects, sessions: [summaryOf({ sessionId: 'r' })] })
    const atlas = partition.groups.find((group) => group.name === 'atlas')
    expect(atlas?.repos).toEqual(['dennisofficial/atlas', 'dennisofficial/atlas-docs'])
  })

  it('shows a No project group only when it has sessions, above every project', () => {
    const empty = partitionSessions({ projects, sessions: [] })
    expect(empty.groups.some((group) => group.projectId === null)).toBe(false)
    const loose = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'placed', projectId: projects[0]?.id ?? null }),
        summaryOf({ sessionId: 'loose', projectId: null }),
      ],
    })
    expect(loose.groups.at(0)).toMatchObject({ name: NO_PROJECT_NAME, projectId: null })
    expect(loose.groups).toHaveLength(2)
  })

  it('files a session of a deleted project nowhere', () => {
    const partition = partitionSessions({
      projects,
      sessions: [summaryOf({ sessionId: 'gone', projectId: 'deleted' })],
    })
    expect(entriesOf(partition)).toEqual([])
  })

  it('marks a session a routine produced, and only that session', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'scheduled', routineId: 'rte-1' }),
        summaryOf({ sessionId: 'manual', routineId: null }),
        summaryOf({ sessionId: 'legacy' }),
      ],
    })
    const routineOf = (id: string) => entriesOf(partition).find((entry) => entry.id === id)?.routine
    expect(routineOf('scheduled')).toBe(true)
    expect(routineOf('manual')).toBe(false)
    expect(routineOf('legacy')).toBe(false)
  })

  it('keeps a session that spawned itself as a peer at the top level', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'main' }),
        summaryOf({ sessionId: 'peer', spawnedBy: 'main', nested: false }),
      ],
    })
    expect(entriesOf(partition).map((entry) => entry.id)).toEqual(['main', 'peer'])
  })

  it('nests a teammate under the session that spawned it', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'main' }),
        summaryOf({ sessionId: 'mate', spawnedBy: 'main', nested: true }),
        summaryOf({ sessionId: 'helper', spawnedBy: 'mate', nested: true }),
      ],
    })
    const roots = entriesOf(partition)
    expect(roots.map((entry) => entry.id)).toEqual(['main'])
    expect(roots[0]?.children.map((entry) => entry.id)).toEqual(['mate'])
    expect(roots[0]?.children[0]?.children.map((entry) => entry.id)).toEqual(['helper'])
  })

  it('keeps a teammate whose spawner is archived or missing', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'archived-main', archivedAt: hoursAgo(2) }),
        summaryOf({ sessionId: 'mate', spawnedBy: 'archived-main', nested: true }),
        summaryOf({ sessionId: 'orphan', spawnedBy: 'vanished', nested: true }),
      ],
    })
    expect(entriesOf(partition).map((entry) => entry.id)).toEqual(['mate', 'orphan'])
    expect(partition.archived[0]?.sessions.map((entry) => entry.id)).toEqual(['archived-main'])
  })

  it('keeps an old session in its project and files archived sessions per project', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'stale', updatedAt: hoursAgo(100) }),
        summaryOf({ sessionId: 'kept' }),
        summaryOf({ sessionId: 'gone', projectId: 'neo', archivedAt: hoursAgo(1) }),
      ],
    })
    expect(partition.archived.map((group) => group.name)).toEqual(['comp-neo'])
    expect(partition.groups[0]?.sessions.map((session) => session.id)).toEqual(['stale', 'kept'])
  })

  it('keeps the raw name apart from the display title', () => {
    const partition = partitionSessions({
      projects,
      sessions: [
        summaryOf({ sessionId: 'named', title: 'Fix login' }),
        summaryOf({ sessionId: 'unnamed', title: null }),
        summaryOf({ sessionId: 'literal', title: 'Untitled' }),
      ],
    })
    const byId = new Map(entriesOf(partition).map((entry) => [entry.id, entry]))
    expect(byId.get('named')?.name).toBe('Fix login')
    expect(byId.get('unnamed')?.name).toBeNull()
    expect(byId.get('unnamed')?.title).toBe('Untitled')
    expect(byId.get('literal')?.name).toBe('Untitled')
  })
})
