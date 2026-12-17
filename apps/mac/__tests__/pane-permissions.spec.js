import { describe, expect, test } from 'bun:test'

import {
  applyPanePermissions,
  createPermissionPolicy,
  originOf,
  permissionGranted,
  promptedPermission,
} from '../pane-permissions.js'

const sessionWith = () => {
  const handlers = {}
  return {
    handlers,
    setPermissionRequestHandler: (handler) => {
      handlers.request = handler
    },
    setPermissionCheckHandler: (handler) => {
      handlers.check = handler
    },
  }
}

const asked = ({ session, permission, url }) =>
  new Promise((resolve) => {
    session.handlers.request({}, permission, resolve, { requestingUrl: url, isMainFrame: true })
  })

describe('permissionGranted', () => {
  test('grants what a page needs to look like the web, without a prompt', () => {
    expect(permissionGranted('clipboard-sanitized-write')).toBe(true)
    expect(permissionGranted('fullscreen')).toBe(true)
  })

  test('never grants the rest on its own', () => {
    for (const permission of ['media', 'geolocation', 'notifications', 'openExternal', 'midi'])
      expect(permissionGranted(permission)).toBe(false)
    expect(promptedPermission('openExternal')).toBe(false)
    expect(promptedPermission('unknown')).toBe(false)
    expect(promptedPermission('media')).toBe(true)
  })
})

describe('originOf', () => {
  test('reads the origin of a page url', () => {
    expect(originOf('https://example.com/path?q=1')).toBe('https://example.com')
    expect(originOf('http://127.0.0.1:4100/')).toBe('http://127.0.0.1:4100')
  })

  test('refuses an opaque, empty or unparseable origin', () => {
    expect(originOf('')).toBeUndefined()
    expect(originOf('null')).toBeUndefined()
    expect(originOf('about:blank')).toBeUndefined()
    expect(originOf('not a url')).toBeUndefined()
    expect(originOf(undefined)).toBeUndefined()
  })
})

describe('createPermissionPolicy', () => {
  test('denies every prompted permission when no prompt is supplied', async () => {
    const policy = createPermissionPolicy()
    expect(await policy.ask({ origin: 'https://example.com', permission: 'media' })).toBe(false)
  })

  test('asks once per origin and permission and remembers the answer', async () => {
    const prompts = []
    const policy = createPermissionPolicy({
      requestPermission: async ({ origin, permission }) => {
        prompts.push({ origin, permission })
        return origin === 'https://example.com'
      },
    })
    expect(await policy.ask({ origin: 'https://example.com', permission: 'media' })).toBe(true)
    expect(await policy.ask({ origin: 'https://example.com', permission: 'media' })).toBe(true)
    expect(await policy.ask({ origin: 'https://other.example', permission: 'media' })).toBe(false)
    expect(prompts).toEqual([
      { origin: 'https://example.com', permission: 'media' },
      { origin: 'https://other.example', permission: 'media' },
    ])
    expect(policy.decided({ origin: 'https://example.com', permission: 'media' })).toBe(true)
    expect(policy.decided({ origin: 'https://other.example', permission: 'media' })).toBe(false)
    expect(policy.decided({ origin: 'https://example.com', permission: 'geolocation' })).toBe(false)
  })

  test('treats a prompt that rejects as a denial', async () => {
    const policy = createPermissionPolicy({
      requestPermission: async () => {
        throw new Error('no window')
      },
    })
    expect(await policy.ask({ origin: 'https://example.com', permission: 'media' })).toBe(false)
    expect(policy.decided({ origin: 'https://example.com', permission: 'media' })).toBe(false)
  })

  test('never asks for an origin it cannot name', async () => {
    let prompts = 0
    const policy = createPermissionPolicy({
      requestPermission: async () => {
        prompts += 1
        return true
      },
    })
    expect(await policy.ask({ origin: undefined, permission: 'media' })).toBe(false)
    expect(prompts).toBe(0)
  })
})

describe('applyPanePermissions', () => {
  test('answers a permission the page may use without a prompt', async () => {
    const session = sessionWith()
    applyPanePermissions({ session })
    expect(await asked({ session, permission: 'fullscreen', url: 'https://example.com' })).toBe(
      true,
    )
    expect(await asked({ session, permission: 'media', url: 'https://example.com' })).toBe(false)
  })

  test('acknowledges an allowed origin ever after through the check handler', async () => {
    const session = sessionWith()
    applyPanePermissions({
      session,
      requestPermission: async ({ origin }) => origin === 'https://example.com',
    })
    expect(session.handlers.check({}, 'geolocation', 'https://example.com')).toBe(false)
    expect(await asked({ session, permission: 'geolocation', url: 'https://example.com/x' })).toBe(
      true,
    )
    expect(session.handlers.check({}, 'geolocation', 'https://example.com')).toBe(true)
    expect(session.handlers.check({}, 'geolocation', 'https://other.example')).toBe(false)
  })

  test('denies a permission it has no way to ask about, and an origin it cannot name', async () => {
    const session = sessionWith()
    applyPanePermissions({ session })
    expect(await asked({ session, permission: 'openExternal', url: 'https://example.com' })).toBe(
      false,
    )
    expect(await asked({ session, permission: 'media', url: 'about:blank' })).toBe(false)
    expect(await asked({ session, permission: 'unknown', url: 'https://example.com' })).toBe(false)
    expect(session.handlers.check({}, 'media', '')).toBe(false)
  })

  test('answers a remembered decision from the profile snapshot without asking', async () => {
    const session = sessionWith()
    let prompts = 0
    applyPanePermissions({
      session,
      initial: [
        { origin: 'https://example.com', permission: 'media', allowed: true },
        { origin: 'https://blocked.example', permission: 'geolocation', allowed: false },
      ],
      requestPermission: async () => {
        prompts += 1
        return true
      },
    })
    expect(session.handlers.check({}, 'media', 'https://example.com')).toBe(true)
    expect(await asked({ session, permission: 'media', url: 'https://example.com' })).toBe(true)
    expect(
      await asked({ session, permission: 'geolocation', url: 'https://blocked.example' }),
    ).toBe(false)
    expect(prompts).toBe(0)
  })
})

describe('permission memory', () => {
  const policyWith = ({ initial, requestPermission } = {}) => {
    const changes = []
    const policy = createPermissionPolicy({
      initial,
      requestPermission,
      changed: () => changes.push('changed'),
    })
    return { changes, policy }
  }

  test('seeds the list from a snapshot, sorted and normalized', () => {
    const { changes, policy } = policyWith({
      initial: [
        { origin: 'https://b.example/path', permission: 'media', allowed: true },
        { origin: 'https://a.example', permission: 'notifications', allowed: false },
        { origin: 'https://a.example', permission: 'geolocation', allowed: true },
      ],
    })
    expect(policy.list()).toEqual([
      { origin: 'https://a.example', permission: 'geolocation', allowed: true },
      { origin: 'https://a.example', permission: 'notifications', allowed: false },
      { origin: 'https://b.example', permission: 'media', allowed: true },
    ])
    expect(changes).toEqual([])
  })

  test('drops a snapshot entry it could never enforce', () => {
    const { policy } = policyWith({
      initial: [
        { origin: undefined, permission: 'media', allowed: true },
        { origin: 'about:blank', permission: 'media', allowed: true },
        { origin: 'https://a.example', permission: 'fullscreen', allowed: false },
        { origin: 'https://a.example', permission: 'unknown', allowed: true },
      ],
    })
    expect(policy.list()).toEqual([])
  })

  test('sets and forgets a decision, telling the owner each time it changes', () => {
    const { changes, policy } = policyWith()
    policy.set({ origin: 'https://a.example/x', permission: 'media', allowed: true })
    expect(policy.list()).toEqual([
      { origin: 'https://a.example', permission: 'media', allowed: true },
    ])
    expect(changes).toEqual(['changed'])

    policy.set({ origin: 'https://a.example', permission: 'media', allowed: true })
    expect(changes).toEqual(['changed'])

    policy.set({ origin: 'https://a.example', permission: 'media', allowed: false })
    expect(policy.list()).toEqual([
      { origin: 'https://a.example', permission: 'media', allowed: false },
    ])
    expect(policy.decided({ origin: 'https://a.example', permission: 'media' })).toBe(false)
    expect(changes).toEqual(['changed', 'changed'])

    policy.set({ origin: 'https://a.example', permission: 'media', allowed: null })
    expect(policy.list()).toEqual([])
    expect(changes).toEqual(['changed', 'changed', 'changed'])

    policy.set({ origin: 'https://a.example', permission: 'media', allowed: null })
    expect(changes).toEqual(['changed', 'changed', 'changed'])
  })

  test('ignores a decision it could never enforce', () => {
    const { changes, policy } = policyWith()
    policy.set({ origin: 'about:blank', permission: 'media', allowed: true })
    policy.set({ origin: 'https://a.example', permission: 'fullscreen', allowed: true })
    policy.set({ origin: 'https://a.example', permission: 'media', allowed: 'yes' })
    policy.set()
    expect(policy.list()).toEqual([])
    expect(changes).toEqual([])
  })

  test('reports a prompted answer and reuses it', async () => {
    const { changes, policy } = policyWith({
      requestPermission: async ({ origin }) => origin === 'https://a.example',
    })
    expect(await policy.ask({ origin: 'https://a.example', permission: 'media' })).toBe(true)
    expect(await policy.ask({ origin: 'https://b.example', permission: 'media' })).toBe(false)
    expect(changes).toEqual(['changed', 'changed'])
    expect(policy.list()).toEqual([
      { origin: 'https://a.example', permission: 'media', allowed: true },
      { origin: 'https://b.example', permission: 'media', allowed: false },
    ])
  })
})
