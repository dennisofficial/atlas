import { describe, expect, it } from 'bun:test'

import type { StreamSessionRow } from '@dltech/atlas-protocol'

import { createSessionsList, type FollowedSessionList } from '../sessions-list'
import { createSessionsFeed } from '../sessions-feed'

const rowOf = (sessionId: string): StreamSessionRow => ({
  sessionId,
  projectId: 'p1',
  title: null,
  naming: true,
  mainThreadId: 'thr',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: '2026-11-05T10:00:00.000Z',
  updatedAt: '2026-11-05T10:00:00.000Z',
  archivedAt: null,
})

const fakeList = () => {
  let rows: readonly StreamSessionRow[] | undefined
  const listeners = new Set<() => void>()
  const projectsListeners = new Set<() => void>()
  const state = { closed: 0 }
  const list: FollowedSessionList = {
    getSnapshot: () => rows,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    subscribeProjectsChanged: (listener) => {
      projectsListeners.add(listener)
      return () => void projectsListeners.delete(listener)
    },
    close: () => void (state.closed += 1),
  }
  const push = (next: readonly StreamSessionRow[]) => {
    rows = next
    for (const listener of listeners) listener()
  }
  const pushSnapshot = (next: readonly StreamSessionRow[]) => {
    push(next)
    for (const listener of projectsListeners) listener()
  }
  const pushProjects = () => {
    for (const listener of projectsListeners) listener()
  }
  return { list, push, pushSnapshot, pushProjects, state, listeners, projectsListeners }
}

const bareList = (followed: FollowedSessionList): FollowedSessionList => ({
  getSnapshot: followed.getSnapshot,
  subscribe: followed.subscribe,
  close: followed.close,
})

describe('sessions feed', () => {
  it('writes nothing before the first snapshot and every change after', () => {
    const fake = fakeList()
    const written: (readonly StreamSessionRow[])[] = []
    const feed = createSessionsFeed({
      follow: () => fake.list,
      write: (rows) => written.push(rows),
    })
    feed.retain()
    expect(written).toEqual([])
    fake.push([rowOf('a')])
    fake.push([rowOf('a'), rowOf('b')])
    expect(written.map((rows) => rows.length)).toEqual([1, 2])
  })

  it('shares one follow across holders and closes after the last release', () => {
    const fake = fakeList()
    let follows = 0
    const feed = createSessionsFeed({
      follow: () => {
        follows += 1
        return fake.list
      },
      write: () => undefined,
    })
    const releaseFirst = feed.retain()
    const releaseSecond = feed.retain()
    expect(follows).toBe(1)
    releaseFirst()
    releaseFirst()
    expect(fake.state.closed).toBe(0)
    releaseSecond()
    expect(fake.state.closed).toBe(1)
    expect(fake.listeners.size).toBe(0)
  })

  it('writes an already-known snapshot when a holder arrives late and follows again after a full release', () => {
    const fake = fakeList()
    fake.push([rowOf('a')])
    const written: (readonly StreamSessionRow[])[] = []
    const feed = createSessionsFeed({
      follow: () => fake.list,
      write: (rows) => written.push(rows),
    })
    feed.retain()()
    feed.retain()
    expect(written).toHaveLength(2)
    expect(fake.state.closed).toBe(1)
  })

  it('asks for projects on a projects change and on every snapshot, not on row deltas', () => {
    const fake = fakeList()
    let projects = 0
    const written: (readonly StreamSessionRow[])[] = []
    const feed = createSessionsFeed({
      follow: () => fake.list,
      write: (rows) => written.push(rows),
      onProjectsChanged: () => void (projects += 1),
    })
    feed.retain()

    fake.pushProjects()
    expect(projects).toBe(1)

    fake.pushSnapshot([rowOf('a')])
    expect(projects).toBe(2)

    fake.pushSnapshot([rowOf('a'), rowOf('b')])
    expect(projects).toBe(3)

    fake.push([rowOf('a'), rowOf('b'), rowOf('c')])
    expect(projects).toBe(3)

    expect(written.map((rows) => rows.length)).toEqual([1, 2, 3])
  })

  it('passes a backlog change on, and stops when the feed is released', () => {
    const list = createSessionsList()
    const heard: (string | undefined)[] = []
    const feed = createSessionsFeed({
      follow: () => ({ ...list.view, close: () => undefined }),
      write: () => undefined,
      onBacklogChanged: (projectId) => void heard.push(projectId),
    })
    const release = feed.retain()
    list.handleMessage({ type: 'backlog-changed', id: 's', projectId: 'p1' })
    release()
    list.handleMessage({ type: 'backlog-changed', id: 's', projectId: 'p1' })
    expect(heard).toEqual(['p1'])
  })

  it('passes a routines change on, and stops when the feed is released', () => {
    const list = createSessionsList()
    const heard: (string | undefined)[] = []
    const feed = createSessionsFeed({
      follow: () => ({ ...list.view, close: () => undefined }),
      write: () => undefined,
      onRoutinesChanged: (projectId) => void heard.push(projectId),
    })
    const release = feed.retain()
    list.handleMessage({ type: 'routines-changed', id: 's', projectId: 'p1' })
    release()
    list.handleMessage({ type: 'routines-changed', id: 's', projectId: 'p1' })
    expect(heard).toEqual(['p1'])
  })

  it('announces projects again on the snapshot of a re-opened connection', () => {
    const fake = fakeList()
    let projects = 0
    const feed = createSessionsFeed({
      follow: () => fake.list,
      write: () => undefined,
      onProjectsChanged: () => void (projects += 1),
    })
    const release = feed.retain()
    fake.pushSnapshot([rowOf('a')])
    release()
    feed.retain()
    fake.pushSnapshot([rowOf('a')])
    expect(projects).toBe(2)
  })

  it('stops asking for projects after the last holder releases', () => {
    const fake = fakeList()
    let projects = 0
    const feed = createSessionsFeed({
      follow: () => fake.list,
      write: () => undefined,
      onProjectsChanged: () => void (projects += 1),
    })
    feed.retain()()
    fake.pushSnapshot([rowOf('a')])
    fake.pushProjects()
    expect(projects).toBe(0)
    expect(fake.projectsListeners.size).toBe(0)
  })

  it('follows a list that announces no projects at all', () => {
    const fake = fakeList()
    const written: (readonly StreamSessionRow[])[] = []
    const feed = createSessionsFeed({
      follow: () => bareList(fake.list),
      write: (rows) => written.push(rows),
      onProjectsChanged: () => {
        throw new Error('a list without projects must not ask for them')
      },
    })
    feed.retain()
    fake.pushSnapshot([rowOf('a')])
    expect(written.map((rows) => rows.length)).toEqual([1])
  })
})
