import { describe, expect, test } from 'bun:test'
import { EventEmitter } from 'node:events'
import { createBrowserProfiles } from '../browser-profiles.js'

const scope = 'group:comp'
const fixture = (disk = new Map()) => {
  const sessions = new Map()
  const signals = []
  const profiles = createBrowserProfiles({
    read: (key) => disk.get(key),
    write: ({ key, data }) => disk.set(key, structuredClone(data)),
    sessionOf: (partition) => {
      const session = Object.assign(new EventEmitter(), {
        setPermissionRequestHandler: () => {},
        setPermissionCheckHandler: () => {},
      })
      sessions.set(partition, session)
      return session
    },
    changed: (id) => signals.push(id),
    setupSession: () => {},
  })
  const request = (action = {}) =>
    profiles.handle({ scope, sessionId: 's1', kind: 'read', ...action })
  return { ...profiles, request, sessions, signals, disk }
}

const create = { kind: 'create', name: ' Work ', profileId: 'default' }
const bookmark = { kind: 'bookmark', url: 'https://linear.app/', title: 'Linear' }

describe('Mac browser profiles', () => {
  test('keeps the existing login jar until a group is assigned and reuses sessions', () => {
    const { request, sessions, prepareProfile } = fixture()
    expect(request().profileId).toBe('default')
    const { profileId, profiles } = request(create)
    expect(profiles).toContainEqual({ id: profileId, name: 'Work' })
    expect(request({ scope: 'group:elsewhere' }).profileId).toBe('default')
    expect(request().profileId).toBe(profileId)
    prepareProfile({ profileId })
    expect([...sessions.keys()]).toEqual(['persist:spike', `persist:atlas-${profileId}`])
  })

  test('isolates a session override until it is chosen as the group default', () => {
    const { request, signals } = fixture()
    const { profileId } = request(create)
    expect(request({ sessionId: 's2' }).profileId).toBe('default')
    request({ kind: 'assign', id: profileId, profileId })
    expect(request({ sessionId: 's2' }).profileId).toBe(profileId)
    request({ kind: 'select', id: 'default', profileId })
    expect(request({ sessionId: 's2' }).profileId).toBe(profileId)
    expect(request().profileId).toBe('default')
    request({ ...bookmark, profileId: 'default' })
    expect(signals.at(-1)).toBe('default')
    request({ kind: 'select', id: profileId, profileId: 'default' })
    request({ kind: 'assign', sessionId: 's2', id: 'default', profileId })
    expect(request().profileId).toBe('default')
  })

  test('persists group selection, bookmarks, permissions and visits across restarts', () => {
    const first = fixture()
    const { profileId } = first.request(create)
    const decision = { origin: 'https://linear.app', permission: 'notifications', allowed: false }
    first.request({ ...bookmark, profileId })
    first.request({ ...decision, profileId, kind: 'permission' })
    const contents = new EventEmitter()
    first.trackPage({ contents, profileId })
    contents.emit('did-navigate', {}, bookmark.url)
    first.flush()
    const { request } = fixture(first.disk)
    expect(request()).toMatchObject({
      profileId,
      bookmarks: [expect.objectContaining({ url: bookmark.url })],
      permissions: [decision],
      history: [expect.objectContaining({ url: bookmark.url })],
    })
    const other = { scope: 'project:other' }
    expect(request(other)).toMatchObject({ bookmarks: [], permissions: [], history: [] })
    expect(
      request({ ...other, kind: 'assign', id: profileId, profileId: 'default' }).bookmarks,
    ).toHaveLength(1)
    request({ kind: 'rename', profileId, name: 'Office' })
    expect(request(other).profiles).toContainEqual({ id: profileId, name: 'Office' })
  })

  test('refuses stale actions and unknown profiles instead of writing into the wrong profile', () => {
    const { request } = fixture()
    const { profileId } = request(create)
    expect(() => request({ ...bookmark, profileId: 'default' })).toThrow()
    expect(() => request({ kind: 'assign', profileId, id: crypto.randomUUID() })).toThrow()
    expect(() => request({ ...create, profileId })).toThrow()
    expect(request().bookmarks).toEqual([])
    expect(request().profileId).toBe(profileId)
  })

  test('does not switch a group if the assignment could not be saved', () => {
    const disk = new Map()
    const { request } = fixture(disk)
    request()
    disk.set = () => {
      throw new Error('no space')
    }
    expect(() => request(create)).toThrow('no space')
    expect(request().profileId).toBe('default')
  })
})
