import { describe, expect, it } from 'bun:test'

import { EStreamErrorCode } from '@dltech/atlas-protocol'

import type { FollowedSessionList } from '../sessions-list'
import { createStreamConnection } from '../stream-connection'
import { createFakeScheduler, createFakeTransport, rowOf, settle } from './support'

const BACKOFF_MS = 250

const setup = () => {
  const clock = createFakeScheduler()
  const fakes = createFakeTransport()
  const connection = createStreamConnection({
    transport: fakes.transport,
    scheduler: clock.scheduler,
  })
  return { connection, clock, ...fakes }
}

const countProjects = (list: FollowedSessionList) => {
  const state = { count: 0 }
  list.subscribeProjectsChanged?.(() => void (state.count += 1))
  return state
}

describe('projects changed on a followed sessions list', () => {
  it('announces a projects change on the list that received the frame', async () => {
    const { connection, lists } = setup()
    const first = connection.followSessions()
    const second = connection.followSessions()
    const firstProjects = countProjects(first)
    const secondProjects = countProjects(second)
    await settle()

    lists[0]?.handlers.handleFrame({ type: 'snapshot', id: 'l1', rows: [rowOf('s1')] })
    lists[1]?.handlers.handleFrame({ type: 'snapshot', id: 'l2', rows: [rowOf('s1')] })
    expect(firstProjects.count).toBe(1)
    expect(secondProjects.count).toBe(1)

    lists[0]?.handlers.handleFrame({ type: 'projects-changed', id: 'l1' })
    expect(firstProjects.count).toBe(2)
    expect(secondProjects.count).toBe(1)
  })

  it('announces projects on the snapshot of a re-subscribed list', async () => {
    const { connection, clock, lists } = setup()
    const list = connection.followSessions()
    const projects = countProjects(list)
    await settle()

    lists[0]?.handlers.handleFrame({ type: 'snapshot', id: 'l1', rows: [rowOf('s1')] })
    expect(projects.count).toBe(1)

    lists[0]?.handlers.handleFrame({ type: 'error', id: 'l1', code: EStreamErrorCode.Internal })
    clock.advance(BACKOFF_MS)
    await settle()
    expect(lists).toHaveLength(2)

    lists[1]?.handlers.handleFrame({ type: 'snapshot', id: 'l2', rows: [rowOf('s1')] })
    expect(projects.count).toBe(2)
  })

  it('announces no projects for a frame that arrives after the list closes', async () => {
    const { connection, lists } = setup()
    const list = connection.followSessions()
    const projects = countProjects(list)
    await settle()

    lists[0]?.handlers.handleFrame({ type: 'snapshot', id: 'l1', rows: [rowOf('s1')] })
    list.close()
    lists[0]?.handlers.handleFrame({ type: 'snapshot', id: 'l1', rows: [rowOf('s1')] })
    lists[0]?.handlers.handleFrame({ type: 'projects-changed', id: 'l1' })
    expect(projects.count).toBe(1)
  })
})
