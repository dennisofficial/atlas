import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { QueryClient } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import type { SessionAccess } from '../auth-api'
import {
  CLOUD_CACHE_KEY,
  forgetCloudCache,
  isFromEarlierPage,
  LEGACY_CLOUD_CACHE_KEYS,
  reconcileCachedAccount,
  restorableClientOf,
  shouldPersistQuery,
} from '../cloud-cache'
import { PROJECTS_KEY, SESSION_QUERY_KEY, SESSIONS_KEY } from '../cloud-keys'

const accessOf = (userId: string, active = true): SessionAccess => ({
  name: 'Ada',
  email: `${userId}@example.com`,
  image: null,
  active,
  userId,
})

const project = {
  id: 'p1',
  name: 'Atlas',
  repo: null,
  baseBranch: null,
  additionalRepos: [],
  groupId: null,
  description: '',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}

const session = {
  sessionId: 'ses-a',
  projectId: 'p1',
  title: 'a',
  naming: false,
  mainThreadId: 'thr-a',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  archivedAt: null,
}

const persistedOf = (entries: { key: string; data: unknown }[]): PersistedClient => ({
  timestamp: 1,
  buster: '1',
  clientState: {
    mutations: [],
    queries: entries.map(({ key, data }) => ({
      queryKey: [key],
      queryHash: JSON.stringify([key]),
      state: {
        data,
        dataUpdateCount: 1,
        dataUpdatedAt: 1,
        error: null,
        errorUpdateCount: 0,
        errorUpdatedAt: 0,
        fetchFailureCount: 0,
        fetchFailureReason: null,
        fetchMeta: null,
        isInvalidated: false,
        status: 'success',
        fetchStatus: 'idle',
      },
    })),
  },
})

const restoredKeys = (persisted: PersistedClient): unknown[] =>
  restorableClientOf(persisted).clientState.queries.map((query) => query.queryKey[0])

const signedInClient = (userId = 'u1'): QueryClient => {
  const client = new QueryClient()
  client.setQueryData([SESSION_QUERY_KEY], { value: accessOf(userId) })
  client.setQueryData([PROJECTS_KEY], { value: [project] })
  client.setQueryData([SESSIONS_KEY], [session])
  return client
}

beforeAll(() => registerDom())
afterAll(async () => {
  await unregisterDom()
})
beforeEach(() => window.localStorage.clear())

describe('restorableClientOf', () => {
  it('keeps the signed-in session and the valid sidebar lists', () => {
    const persisted = persistedOf([
      { key: SESSION_QUERY_KEY, data: { value: accessOf('u1') } },
      { key: PROJECTS_KEY, data: { value: [project] } },
      { key: SESSIONS_KEY, data: [session] },
    ])
    expect(restoredKeys(persisted)).toEqual([SESSION_QUERY_KEY, PROJECTS_KEY, SESSIONS_KEY])
  })

  it('drops lists whose shape no longer parses and keys it does not own', () => {
    const persisted = persistedOf([
      { key: SESSION_QUERY_KEY, data: { value: accessOf('u1') } },
      { key: PROJECTS_KEY, data: { value: [{ id: 'p1' }] } },
      { key: SESSIONS_KEY, data: 'broken' },
      { key: 'routines', data: [] },
    ])
    expect(restoredKeys(persisted)).toEqual([SESSION_QUERY_KEY])
  })

  it('restores nothing without a signed-in, active account', () => {
    for (const access of [null, accessOf('u1', false), { ...accessOf('u1'), userId: undefined }]) {
      const persisted = persistedOf([
        { key: SESSION_QUERY_KEY, data: { value: access } },
        { key: PROJECTS_KEY, data: { value: [project] } },
      ])
      expect(restoredKeys(persisted)).toEqual([])
    }
  })
})

describe('shouldPersistQuery', () => {
  const persistedKeysOf = (client: QueryClient): unknown[] =>
    client
      .getQueryCache()
      .getAll()
      .filter(shouldPersistQuery(client))
      .map((query) => query.queryKey[0])

  it('persists only the session and sidebar queries of a signed-in account', () => {
    const client = signedInClient()
    client.setQueryData(['routines'], [])
    expect(persistedKeysOf(client)).toEqual([SESSION_QUERY_KEY, PROJECTS_KEY, SESSIONS_KEY])
  })

  it('persists nothing once the account is signed out', () => {
    const client = signedInClient()
    client.setQueryData([SESSION_QUERY_KEY], { value: null })
    expect(persistedKeysOf(client)).toEqual([])
  })
})

describe('reconcileCachedAccount', () => {
  const seedStorage = () => {
    window.localStorage.setItem(CLOUD_CACHE_KEY, '{}')
    for (const key of LEGACY_CLOUD_CACHE_KEYS) window.localStorage.setItem(key, '{}')
  }

  it('keeps everything when the network confirms the cached account', () => {
    seedStorage()
    const client = signedInClient('u1')
    reconcileCachedAccount({ client, access: accessOf('u1') })
    expect(client.getQueryData([PROJECTS_KEY])).toEqual({ value: [project] })
    expect(window.localStorage.getItem(CLOUD_CACHE_KEY)).toBe('{}')
  })

  it('drops the cached lists and storage when the account is signed out', () => {
    for (const access of [null, accessOf('u1', false)]) {
      seedStorage()
      const client = signedInClient('u1')
      reconcileCachedAccount({ client, access })
      expect(client.getQueryData([PROJECTS_KEY])).toBeUndefined()
      expect(client.getQueryData([SESSIONS_KEY])).toBeUndefined()
      expect(window.localStorage.getItem(CLOUD_CACHE_KEY)).toBeNull()
    }
  })

  it('drops the cached lists of another account', () => {
    seedStorage()
    const client = signedInClient('u1')
    reconcileCachedAccount({ client, access: accessOf('u2') })
    expect(client.getQueryData([PROJECTS_KEY])).toBeUndefined()
    expect(client.getQueryData([SESSIONS_KEY])).toBeUndefined()
    expect(window.localStorage.getItem(CLOUD_CACHE_KEY)).toBeNull()
  })

  it('does nothing when no account was cached', () => {
    seedStorage()
    const client = new QueryClient()
    client.setQueryData([PROJECTS_KEY], { value: [project] })
    reconcileCachedAccount({ client, access: null })
    expect(client.getQueryData([PROJECTS_KEY])).toEqual({ value: [project] })
    expect(window.localStorage.getItem(CLOUD_CACHE_KEY)).toBe('{}')
  })
})

describe('forgetCloudCache', () => {
  it('removes the cache and the unkeyed sessions cache of earlier builds', () => {
    window.localStorage.setItem(CLOUD_CACHE_KEY, '{}')
    window.localStorage.setItem('atlas:sidebar-v2-sessions', '{}')
    window.localStorage.setItem('atlas:other', 'kept')
    forgetCloudCache()
    expect(window.localStorage.getItem(CLOUD_CACHE_KEY)).toBeNull()
    expect(window.localStorage.getItem('atlas:sidebar-v2-sessions')).toBeNull()
    expect(window.localStorage.getItem('atlas:other')).toBe('kept')
  })
})

describe('isFromEarlierPage', () => {
  it('tells data from an earlier page apart from data fetched by this page', () => {
    expect(isFromEarlierPage({ updatedAt: 900, pageStartedAt: 1000 })).toBe(true)
    expect(isFromEarlierPage({ updatedAt: 1100, pageStartedAt: 1000 })).toBe(false)
    expect(isFromEarlierPage({ updatedAt: 0, pageStartedAt: 1000 })).toBe(false)
  })
})
