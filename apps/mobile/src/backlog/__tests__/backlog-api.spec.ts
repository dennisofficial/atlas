import { CLOSED_BACKLOG_STATES } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { itemOf, setupBacklog } from './backlog-fixtures'

describe('mobile backlog API', () => {
  it('lists the open items of a project without a routine filter', async () => {
    const { client, requests } = setupBacklog({ 'backlog.list': { items: [itemOf()], total: 1 } })
    expect(await client.list({ projectId: 'p1' })).toEqual({ items: [itemOf()], total: 1 })
    expect(requests).toEqual([{ route: 'backlog.list', input: { projectId: 'p1' } }])
  })

  it('asks for the items without a routine with a null filter', async () => {
    const { client, requests } = setupBacklog({ 'backlog.list': { items: [], total: 0 } })
    await client.list({ projectId: 'p1', routineId: null })
    expect(requests[0]?.input).toEqual({ projectId: 'p1', routineId: null })
  })

  it('asks for the closed states only when the closed items are opened', async () => {
    const { client, requests } = setupBacklog({ 'backlog.list': { items: [], total: 4 } })
    await client.closed({ projectId: 'p1', routineId: 'rt_1' })
    expect(requests[0]?.input).toEqual({
      projectId: 'p1',
      states: [...CLOSED_BACKLOG_STATES],
      routineId: 'rt_1',
    })
  })

  it('sends the search for open and for closed states', async () => {
    const { client, requests } = setupBacklog({ 'backlog.list': { items: [], total: 0 } })
    await client.list({ projectId: 'p1', query: 'flaky' })
    await client.closed({ projectId: 'p1', query: 'flaky' })
    await client.closedTotal({ projectId: 'p1', query: 'flaky' })
    expect(requests.map((request) => request.input)).toEqual([
      { projectId: 'p1', query: 'flaky' },
      { projectId: 'p1', states: [...CLOSED_BACKLOG_STATES], query: 'flaky' },
      { projectId: 'p1', states: [...CLOSED_BACKLOG_STATES], query: 'flaky', limit: 1 },
    ])
  })

  it('sends no search when the field is empty', async () => {
    const { client, requests } = setupBacklog({ 'backlog.list': { items: [], total: 0 } })
    await client.list({ projectId: 'p1', query: '' })
    expect(requests[0]?.input).toEqual({ projectId: 'p1' })
  })

  it('asks for the shipped items of one routine', async () => {
    const { client, requests } = setupBacklog({ 'backlog.list': { items: [itemOf()], total: 4 } })
    expect((await client.shipped({ projectId: 'p1', routineId: 'rt-1' })).total).toBe(4)
    expect(requests[0]?.input).toEqual({
      projectId: 'p1',
      routineId: 'rt-1',
      states: ['shipped'],
    })
  })

  it('counts the closed items without loading them all', async () => {
    const { client, requests } = setupBacklog({ 'backlog.list': { items: [itemOf()], total: 12 } })
    expect(await client.closedTotal({ projectId: 'p1' })).toBe(12)
    expect(requests[0]?.input).toMatchObject({ limit: 1 })
  })

  it('unwraps the open questions of every project', async () => {
    const asked = { ...itemOf(), projectName: 'Atlas' }
    const { client } = setupBacklog({ 'backlog.decisions': { items: [asked] } })
    expect(await client.decisions()).toEqual([asked])
  })

  it('keeps the routines of one project', async () => {
    const routines = [
      { routineId: 'rt_1', projectId: 'p1' },
      { routineId: 'rt_2', projectId: 'p2' },
    ]
    const { client } = setupBacklog({ 'routines.list': { routines } })
    expect((await client.routines({ projectId: 'p1' })).map((r) => r.routineId)).toEqual(['rt_1'])
  })
})
