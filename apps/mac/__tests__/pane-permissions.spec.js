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
})
