import { describe, expect, test } from 'bun:test'
import { EventEmitter } from 'node:events'

import { createBrowserProfiles } from '../browser-profiles.js'

const scope = 'group:comp'

const fixture = (disk = new Map()) => {
  const writes = []
  const profiles = createBrowserProfiles({
    read: (key) => disk.get(key),
    write: ({ key, data }) => {
      writes.push(key)
      disk.set(key, structuredClone(data))
    },
    sessionOf: () =>
      Object.assign(new EventEmitter(), {
        setPermissionRequestHandler: () => {},
        setPermissionCheckHandler: () => {},
      }),
    changed: () => {},
    setupSession: () => {},
  })
  const request = (action = {}) =>
    profiles.handle({ scope, sessionId: 's1', kind: 'read', ...action })
  return { ...profiles, request, writes, disk }
}

const work = (request) => request({ kind: 'create', name: 'Work', profileId: 'default' }).profileId

const idOf = (profiles, args) => profiles.signInProfileOf({ sessionId: 's1', ...args })?.id

describe('the profile a sign-in copy uses', () => {
  test('is the only profile when there is no other', () => {
    const profiles = fixture()

    expect(profiles.signInProfileOf({ sessionId: 's1' })).toEqual({
      id: 'default',
      name: 'Default',
    })
  })

  test('is unknown with several profiles, no pane shown and no live tab', () => {
    const disk = new Map()
    work(fixture(disk).request)

    expect(fixture(disk).signInProfileOf({ sessionId: 'never-shown' })).toBeUndefined()
  })

  test('is the profile of a live tab when no pane was shown', () => {
    const disk = new Map()
    const first = fixture(disk)
    const id = work(first.request)

    expect(
      fixture(disk).signInProfileOf({ sessionId: 'never-shown', liveProfileId: id })?.name,
    ).toBe('Work')
  })

  test('is the one chosen for the session, over a live tab, across restarts', () => {
    const disk = new Map()
    const id = work(fixture(disk).request)

    expect(idOf(fixture(disk), { liveProfileId: 'default' })).toBe(id)
  })

  test('follows a later choice for the group', () => {
    const profiles = fixture()
    const id = work(profiles.request)
    profiles.request({ sessionId: 's2' })
    profiles.request({ kind: 'assign', id, profileId: id })

    expect(profiles.signInProfileOf({ sessionId: 's2' })?.id).toBe(id)
  })

  test('remembers a session once until its scope changes', () => {
    const profiles = fixture()
    profiles.request()
    profiles.request()
    expect(profiles.writes.filter((key) => key === 'sessions')).toHaveLength(1)
    profiles.request({ scope: 'project:atlas' })
    expect(profiles.writes.filter((key) => key === 'sessions')).toHaveLength(2)
    expect(profiles.disk.get('sessions')).toEqual({ s1: 'project:atlas' })
  })
})
