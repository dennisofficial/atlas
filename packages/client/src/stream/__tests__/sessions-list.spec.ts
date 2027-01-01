import { describe, expect, it } from 'bun:test'

import { streamServerMessageSchema } from '@dltech/atlas-protocol'

import { createSessionsList, sessionsListFrameHandler } from '../sessions-list'
import { rowOf } from './support'

const counter = () => {
  const state = { count: 0 }
  return { state, listener: () => void (state.count += 1) }
}

describe('sessions list', () => {
  it('ignores deltas until the first snapshot arrives', () => {
    const list = createSessionsList()
    let changes = 0
    list.view.subscribe(() => void (changes += 1))
    list.handleMessage({ type: 'upsert', id: 's', row: rowOf('a') })
    list.handleMessage({ type: 'remove', id: 's', sessionId: 'a' })
    expect(list.view.getSnapshot()).toBeUndefined()
    expect(changes).toBe(0)
    list.handleMessage({ type: 'snapshot', id: 's', rows: [rowOf('a'), rowOf('b')] })
    list.handleMessage({ type: 'upsert', id: 's', row: rowOf('c') })
    expect(list.view.getSnapshot()?.map((row) => row.sessionId)).toEqual(['a', 'b', 'c'])
  })

  it('reads a snapshot whose rows carry fields this client does not know', () => {
    const parsed = streamServerMessageSchema.safeParse({
      type: 'snapshot',
      id: 's',
      rows: [{ ...rowOf('a'), addedLater: { status: 'running' } }],
    })
    expect(parsed.success).toBe(true)
  })

  it('announces projects-changed without touching the session rows', () => {
    const list = createSessionsList()
    const rows = counter()
    const projects = counter()
    list.handleMessage({ type: 'snapshot', id: 's', rows: [rowOf('a')] })
    const before = list.view.getSnapshot()
    list.view.subscribe(rows.listener)
    list.view.subscribeProjectsChanged?.(projects.listener)

    list.handleMessage({ type: 'projects-changed', id: 'l1' })

    expect(projects.state.count).toBe(1)
    expect(rows.state.count).toBe(0)
    expect(list.view.getSnapshot()).toBe(before)
  })

  it('announces projects on every snapshot, including a repeat, and never on a delta', () => {
    const list = createSessionsList()
    const projects = counter()
    list.view.subscribeProjectsChanged?.(projects.listener)

    list.handleMessage({ type: 'snapshot', id: 's', rows: [rowOf('a')] })
    list.handleMessage({ type: 'snapshot', id: 's', rows: [rowOf('a')] })
    expect(projects.state.count).toBe(2)

    list.handleMessage({ type: 'upsert', id: 's', row: rowOf('b') })
    list.handleMessage({ type: 'remove', id: 's', sessionId: 'b' })
    expect(projects.state.count).toBe(2)
  })

  it('announces a backlog change with its project, and any project on a snapshot', () => {
    const list = createSessionsList()
    const heard: (string | undefined)[] = []
    const rows = counter()
    const stop = list.view.subscribeBacklogChanged?.((projectId) => heard.push(projectId))
    list.handleMessage({ type: 'snapshot', id: 's', rows: [rowOf('a')] })
    list.view.subscribe(rows.listener)
    list.handleMessage({ type: 'backlog-changed', id: 's', projectId: 'p1' })
    list.handleMessage({ type: 'projects-changed', id: 's' })
    stop?.()
    list.handleMessage({ type: 'backlog-changed', id: 's', projectId: 'p1' })
    expect(heard).toEqual([undefined, 'p1'])
    expect(rows.state.count).toBe(0)
  })

  it('announces a routines change with its project, and any project on a snapshot', () => {
    const list = createSessionsList()
    const heard: (string | undefined)[] = []
    const rows = counter()
    const stop = list.view.subscribeRoutinesChanged?.((projectId) => heard.push(projectId))
    list.handleMessage({ type: 'snapshot', id: 's', rows: [rowOf('a')] })
    list.view.subscribe(rows.listener)
    list.handleMessage({ type: 'routines-changed', id: 's', projectId: 'p1' })
    list.handleMessage({ type: 'backlog-changed', id: 's', projectId: 'p2' })
    stop?.()
    list.handleMessage({ type: 'routines-changed', id: 's', projectId: 'p1' })
    expect(heard).toEqual([undefined, 'p1'])
    expect(rows.state.count).toBe(0)
  })

  it('stops announcing projects once its listener unsubscribes', () => {
    const list = createSessionsList()
    const projects = counter()
    const unsubscribe = list.view.subscribeProjectsChanged?.(projects.listener)
    list.handleMessage({ type: 'projects-changed', id: 'l1' })
    unsubscribe?.()
    list.handleMessage({ type: 'projects-changed', id: 'l1' })
    list.handleMessage({ type: 'snapshot', id: 's', rows: [rowOf('a')] })
    expect(projects.state.count).toBe(1)
  })
})

describe('the sessions list frame handler', () => {
  const retryOf = () => {
    const state = { failed: 0, settled: 0 }
    return {
      state,
      retry: {
        failed: () => void (state.failed += 1),
        settled: () => void (state.settled += 1),
        cancel: () => undefined,
      },
    }
  }

  it('passes a projects-changed frame to the list as a projects announcement', () => {
    const list = createSessionsList()
    const retry = retryOf()
    const projects = counter()
    list.view.subscribeProjectsChanged?.(projects.listener)
    const handle = sessionsListFrameHandler({ list, retry: retry.retry, stop: () => undefined })

    handle({ type: 'projects-changed', id: 'l1' })

    expect(projects.state.count).toBe(1)
    expect(retry.state.settled).toBe(0)
    expect(retry.state.failed).toBe(0)
  })

  it('settles the list retry on a snapshot and announces projects', () => {
    const list = createSessionsList()
    const retry = retryOf()
    const projects = counter()
    list.view.subscribeProjectsChanged?.(projects.listener)
    const handle = sessionsListFrameHandler({ list, retry: retry.retry, stop: () => undefined })

    handle({ type: 'snapshot', id: 'l1', rows: [rowOf('a')] })

    expect(retry.state.settled).toBe(1)
    expect(projects.state.count).toBe(1)
  })

  it('ignores a frame that is none of the list messages', () => {
    const list = createSessionsList()
    const retry = retryOf()
    const projects = counter()
    const rows = counter()
    list.view.subscribeProjectsChanged?.(projects.listener)
    list.view.subscribe(rows.listener)
    const handle = sessionsListFrameHandler({ list, retry: retry.retry, stop: () => undefined })

    handle({ type: 'pong' })

    expect(projects.state.count).toBe(0)
    expect(rows.state.count).toBe(0)
    expect(retry.state.settled).toBe(0)
  })
})
