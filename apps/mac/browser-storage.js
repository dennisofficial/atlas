import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { session, shell, systemPreferences, dialog, WebContentsView } from 'electron'

import { createBrowserProfiles } from './browser-profiles.js'
import { trustedWindowOf } from './pane-sender.js'
import { presentElectronToGoogleSignIn } from './pane-user-agent.js'
import { requestBrowserPermission } from './request-browser-permission.js'
import { setupWebAuthn } from './webauthn.js'

export function profileStorage(directory) {
  const pathOf = (key) => join(directory, `${key}.json`)
  return {
    read: (key) => {
      try {
        return JSON.parse(readFileSync(pathOf(key), 'utf8'))
      } catch (error) {
        if (error.code === 'ENOENT') return undefined
        throw error
      }
    },
    write: ({ key, data }) => {
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      const file = pathOf(key)
      const temporary = `${file}.tmp`
      writeFileSync(temporary, JSON.stringify(data), { mode: 0o600 })
      renameSync(temporary, file)
    },
  }
}

const cookieViews = new Set()

const createCookiePage = ({ partition }) => {
  const view = new WebContentsView({
    webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  cookieViews.add(view)
  view.webContents.once('destroyed', () => cookieViews.delete(view))
  return view.webContents
}

export const browserProfileHooks = (profilesNow) => ({
  prepareProfile: (args) => profilesNow().prepareProfile(args),
  trackPage: (args) => profilesNow().trackPage(args),
  signInHost: {
    dialog,
    createCookiePage,
    profileOf: (args) => profilesNow().signInProfileOf(args),
  },
})

export function setupBrowserProfiles({
  app,
  dialog,
  ipcMain,
  windowNow,
  windowOf,
  electronUserAgent,
}) {
  const attachWebAuthn = setupWebAuthn({
    app,
    systemPreferences,
    dialog,
    windowNow,
    log: (message) => console.error('[browser]', message),
  })
  const profiles = createBrowserProfiles({
    ...profileStorage(join(app.getPath('userData'), 'browser')),
    setupSession: (profileSession) => {
      attachWebAuthn(profileSession)
      presentElectronToGoogleSignIn({ session: profileSession, electronUserAgent })
    },
    requestPermission: ({ origin, permission }) =>
      requestBrowserPermission({ dialog, win: windowNow(), origin, permission }),
    sessionOf: (partition) => session.fromPartition(partition),
    reveal: (path) => shell.showItemInFolder(path),
    changed: (profileId, error) => {
      const win = windowNow()
      if (win && !win.isDestroyed())
        win.webContents.send('atlas-desktop:profile-changed', { profileId, error })
    },
  })
  ipcMain.handle('atlas-desktop:profile', (event, request) => {
    if (!trustedWindowOf({ sender: event.sender, windowOf })) return null
    try {
      return profiles.handle(request)
    } catch (error) {
      return { error: error.code ? 'Could not access browser data on this Mac.' : error.message }
    }
  })
  app.on('will-quit', () => {
    try {
      profiles.flush()
    } catch (error) {
      console.error('[browser] Could not save browser data', error)
    }
  })
  return profiles
}
