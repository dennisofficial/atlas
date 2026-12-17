import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'bun:test'

import {
  EWebAuthn,
  WEBAUTHN_APP_BUNDLE_ID,
  WEBAUTHN_KEYCHAIN_ACCESS_GROUP,
  WEBAUTHN_TEAM_ID,
  attachWebAuthnAccountPicker,
  configureTouchIdWebAuthn,
  setupWebAuthn,
} from '../webauthn.js'

const appRoot = join(import.meta.dir, '..')
const entitlements = readFileSync(join(appRoot, 'build', 'entitlements.mac.plist'), 'utf8')
const inherit = readFileSync(join(appRoot, 'build', 'entitlements.inherit.plist'), 'utf8')
const electronBuilder = readFileSync(join(appRoot, 'electron-builder.yml'), 'utf8')

const ACCOUNTS = [
  { credentialId: 'first-credential', displayName: 'One', name: 'one@example.com' },
  { credentialId: 'second-credential', name: 'two@example.com' },
]

function fakeApp({ touchID = true, configureThrows = false, webAuthn = true } = {}) {
  const configured = []
  const app = {
    configured,
    ...(webAuthn
      ? {
          configureWebAuthn: (options) => {
            if (configureThrows) throw new Error('keychain group is not entitled')
            configured.push(options)
          },
        }
      : {}),
  }
  return {
    app,
    configured,
    systemPreferences: {
      canPromptTouchID: () => {
        if (touchID === 'throws') throw new Error('no system preference')
        return touchID
      },
    },
  }
}

function fakeSession() {
  const listeners = []
  return {
    on: (name, handler) => {
      if (name === 'select-webauthn-account') listeners.push(handler)
    },
    listeners: () => listeners,
  }
}

function fakeDialog({ response = 0, reject } = {}) {
  const shown = []
  return {
    shown,
    showMessageBox: async (...args) => {
      shown.push(args)
      if (reject !== undefined) throw reject
      return { response }
    },
  }
}

const askOnce = async ({ session, details }) => {
  const [handler] = session.listeners()
  return new Promise((resolve) => handler({}, details, (credentialId) => resolve(credentialId)))
}

describe('configuring the Touch ID platform authenticator', () => {
  test('turns it on with the group the signed app is entitled to', () => {
    const { app, systemPreferences } = fakeApp()
    const result = configureTouchIdWebAuthn({ app, systemPreferences, platform: 'darwin' })
    expect(result).toEqual({
      available: true,
      reason: EWebAuthn.Available,
      keychainAccessGroup: WEBAUTHN_KEYCHAIN_ACCESS_GROUP,
    })
    expect(app.configured).toEqual([
      {
        touchID: {
          keychainAccessGroup: '9H7HK25CVR.io.byatlas.mac.webauthn',
          promptReason: 'sign in to $1',
        },
      },
    ])
  })

  test('leaves every other platform alone', () => {
    const { app, systemPreferences } = fakeApp()
    const result = configureTouchIdWebAuthn({ app, systemPreferences, platform: 'linux' })
    expect(result).toEqual({ available: false, reason: EWebAuthn.NotMac })
    expect(app.configured).toEqual([])
  })

  test('reports an Electron that predates the API instead of calling it', () => {
    const { app, systemPreferences } = fakeApp({ webAuthn: false })
    expect(configureTouchIdWebAuthn({ app, systemPreferences, platform: 'darwin' })).toEqual({
      available: false,
      reason: EWebAuthn.UnsupportedElectron,
    })
  })

  test('leaves a Mac without a Secure Enclave or a password unconfigured', () => {
    const { app, systemPreferences } = fakeApp({ touchID: false })
    expect(configureTouchIdWebAuthn({ app, systemPreferences, platform: 'darwin' })).toEqual({
      available: false,
      reason: EWebAuthn.NoTouchId,
    })
    expect(app.configured).toEqual([])
  })

  test('asks nothing of a platform that cannot answer', () => {
    const { app, systemPreferences } = fakeApp({ touchID: 'throws' })
    const lines = []
    const result = configureTouchIdWebAuthn({
      app,
      systemPreferences,
      platform: 'darwin',
      log: (line) => lines.push(line),
    })
    expect(result).toEqual({ available: false, reason: EWebAuthn.NoTouchId })
    expect(lines).toEqual(['asking whether this Mac has Touch ID failed: no system preference'])
  })

  test('keeps the app running when macOS refuses the group', () => {
    const { app, systemPreferences } = fakeApp({ configureThrows: true })
    const lines = []
    const result = configureTouchIdWebAuthn({
      app,
      systemPreferences,
      platform: 'darwin',
      log: (line) => lines.push(line),
    })
    expect(result).toEqual({ available: false, reason: EWebAuthn.ConfigureFailed })
    expect(lines).toEqual(['Could not enable Touch ID passkeys: keychain group is not entitled'])
  })
})

describe('setupWebAuthn', () => {
  test('configures once and hands back a session attach for the browser', () => {
    const { app, systemPreferences } = fakeApp()
    const dialog = fakeDialog()
    const attach = setupWebAuthn({ app, systemPreferences, dialog, platform: 'darwin' })
    const session = fakeSession()
    attach(session)
    attach(session)
    expect(app.configured).toHaveLength(1)
    expect(session.listeners()).toHaveLength(1)
  })

  test('attaches nothing off macOS, where there is no Touch ID to ask for', () => {
    const { app, systemPreferences } = fakeApp()
    const attach = setupWebAuthn({
      app,
      systemPreferences,
      dialog: fakeDialog(),
      platform: 'linux',
    })
    const session = fakeSession()
    attach(session)
    expect(session.listeners()).toHaveLength(0)
    expect(app.configured).toEqual([])
  })

  test('still asks which account when Touch ID could not be configured for this build', () => {
    const { app, systemPreferences } = fakeApp({ configureThrows: true })
    const attach = setupWebAuthn({
      app,
      systemPreferences,
      dialog: fakeDialog(),
      platform: 'darwin',
      log: () => {},
    })
    const session = fakeSession()
    attach(session)
    expect(session.listeners()).toHaveLength(1)
  })
})

describe('the account picker', () => {
  test('answers the only account without asking, which Electron otherwise cancels', async () => {
    const dialog = fakeDialog()
    const session = fakeSession()
    attachWebAuthnAccountPicker({ session, dialog, windowNow: () => undefined })
    expect(
      await askOnce({
        session,
        details: { relyingPartyId: 'example.com', accounts: [ACCOUNTS[0]] },
      }),
    ).toBe('first-credential')
    expect(dialog.shown).toEqual([])
  })

  test('cancels a request that lists no account on this Mac', async () => {
    const session = fakeSession()
    attachWebAuthnAccountPicker({ session, dialog: fakeDialog(), windowNow: () => undefined })
    expect(
      await askOnce({ session, details: { relyingPartyId: 'example.com', accounts: [] } }),
    ).toBeUndefined()
  })

  test('asks the Mac which account, labelled the way the passkey recorded it', async () => {
    const dialog = fakeDialog({ response: 1 })
    const session = fakeSession()
    attachWebAuthnAccountPicker({ session, dialog, windowNow: () => undefined })
    expect(
      await askOnce({ session, details: { relyingPartyId: 'example.com', accounts: ACCOUNTS } }),
    ).toBe('second-credential')
    expect(dialog.shown).toHaveLength(1)
    const [options] = dialog.shown[0]
    expect(options).toMatchObject({
      type: 'question',
      message: 'Sign in to example.com',
      buttons: ['One', 'two@example.com', 'Cancel'],
      defaultId: 0,
      cancelId: 2,
    })
  })

  test('parents the dialog to the presented window so it opens as a sheet', async () => {
    const dialog = fakeDialog({ response: 0 })
    const session = fakeSession()
    const win = { id: 'window' }
    attachWebAuthnAccountPicker({ session, dialog, windowNow: () => win })
    await askOnce({ session, details: { relyingPartyId: 'example.com', accounts: ACCOUNTS } })
    expect(dialog.shown[0][0]).toBe(win)
    expect(dialog.shown[0][1]).toMatchObject({ message: 'Sign in to example.com' })
  })

  test('cancels a cancelled dialog rather than answering a stranger', async () => {
    const session = fakeSession()
    attachWebAuthnAccountPicker({
      session,
      dialog: fakeDialog({ response: 2 }),
      windowNow: () => undefined,
    })
    expect(
      await askOnce({ session, details: { relyingPartyId: 'example.com', accounts: ACCOUNTS } }),
    ).toBeUndefined()
  })

  test('cancels when the dialog cannot open, and says why', async () => {
    const lines = []
    const session = fakeSession()
    attachWebAuthnAccountPicker({
      session,
      dialog: fakeDialog({ reject: new Error('no window to ask in') }),
      windowNow: () => undefined,
      log: (line) => lines.push(line),
    })
    expect(
      await askOnce({ session, details: { relyingPartyId: 'example.com', accounts: ACCOUNTS } }),
    ).toBeUndefined()
    expect(lines).toEqual(['asking which account to sign in with failed: no window to ask in'])
  })
})

describe('the signed entitlements', () => {
  test('carry the group Electron stores Touch ID credentials under', () => {
    const groups = /<key>keychain-access-groups<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(
      entitlements,
    )
    expect(groups?.[1].match(/<string>([^<]+)<\/string>/g)).toEqual([
      `<string>${WEBAUTHN_KEYCHAIN_ACCESS_GROUP}</string>`,
    ])
  })

  test('name the app Electron is configured for and the team the release signs with', () => {
    const ci = readFileSync(join(appRoot, '..', '..', '.github', 'workflows', 'ci.yml'), 'utf8')
    expect(electronBuilder).toContain(`appId: ${WEBAUTHN_APP_BUNDLE_ID}`)
    expect(ci).toContain(`CSC_NAME: 'Dennis Lysenko (${WEBAUTHN_TEAM_ID})'`)
    expect(WEBAUTHN_KEYCHAIN_ACCESS_GROUP).toBe(
      `${WEBAUTHN_TEAM_ID}.${WEBAUTHN_APP_BUNDLE_ID}.webauthn`,
    )
  })

  test('keep the runtime helper and the push entitlement as they were', () => {
    expect(inherit).not.toContain('keychain-access-groups')
    expect(entitlements).toContain('<key>com.apple.developer.aps-environment</key>')
    expect(entitlements).not.toContain('com.apple.developer.web-browser')
    expect(entitlements).not.toContain('com.apple.developer.associated-domains')
  })
})
