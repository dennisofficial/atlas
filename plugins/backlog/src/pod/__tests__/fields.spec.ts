import { describe, expect, it } from 'bun:test'

import { fakeBacklog, invoke, rig, textOf } from './support'

describe('fields that an action does not take', () => {
  it.each([
    [{ action: 'add', title: 'a', problem: 'b', area: ['src'] }, '"add" does not take area'],
    [{ action: 'add', title: 'a', problem: 'b', state: 'dropped' }, '"add" does not take state'],
    [{ action: 'claim', item: 1, area: ['src'], note: 'n' }, '"claim" does not take note'],
    [{ action: 'update', item: 1, title: 'a', area: ['src'] }, '"update" does not take area'],
    [{ action: 'read', item: 1, query: 'q' }, '"read" does not take query'],
    [{ action: 'list', item: 1 }, '"list" does not take item'],
    [{ action: 'release', item: 1, reason: 'r' }, '"release" does not take reason'],
  ])('refuses %o', async (input, message) => {
    const fake = fakeBacklog()
    const outcome = await invoke({ ctx: rig(fake.port).ctx, input })

    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).toContain(message)
    expect(fake.calls).toEqual([])
  })
})
