import { describe, expect, test } from 'bun:test'

import {
  chromeUserAgentOf,
  GOOGLE_SIGN_IN_URLS,
  presentAsChrome,
  presentElectronToGoogleSignIn,
} from '../pane-user-agent.js'

const PLATFORM =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)'
const CHROME = `${PLATFORM} Chrome/156.0.0.0 Safari/537.36`
const ELECTRON = `${PLATFORM} @dltech/atlas-mac/2.102.4 Chrome/156.0.8078.100 Electron/45.3.2 Safari/537.36`

const sessionWithHook = () => {
  const hook = {}
  const session = {
    webRequest: {
      onBeforeSendHeaders: (filter, listener) => Object.assign(hook, { filter, listener }),
    },
  }
  return { session, hook }
}

describe('the user agent of a browser pane', () => {
  test('drops the app and Electron names that sites reject as an unsupported browser', () => {
    expect(chromeUserAgentOf(ELECTRON)).toBe(CHROME)
  })

  test('drops an app name that contains spaces', () => {
    const named = `${PLATFORM} Atlas Mac/2.0.0 Chrome/156.0.8078.100 Electron/45.3.2 Safari/537.36`
    expect(chromeUserAgentOf(named)).toBe(CHROME)
  })

  test('leaves a Chrome user agent as it is', () => {
    expect(chromeUserAgentOf(CHROME)).toBe(CHROME)
  })

  test('applies to the whole app, so a popup gets it on its first request', () => {
    const app = { userAgentFallback: ELECTRON }
    presentAsChrome(app)
    expect(app.userAgentFallback).toBe(CHROME)
  })

  test('hands back the Electron user agent it replaced', () => {
    expect(presentAsChrome({ userAgentFallback: ELECTRON })).toBe(ELECTRON)
  })

  test('sends the Electron user agent to Google sign-in and keeps the other headers', () => {
    const { session, hook } = sessionWithHook()
    presentElectronToGoogleSignIn({ session, electronUserAgent: ELECTRON })
    let answer
    hook.listener(
      { requestHeaders: { 'User-Agent': CHROME, Referer: 'https://auth.monday.com/' } },
      (response) => {
        answer = response
      },
    )
    expect(answer).toEqual({
      requestHeaders: { 'User-Agent': ELECTRON, Referer: 'https://auth.monday.com/' },
    })
  })

  test('leaves every host other than Google sign-in on the Chrome user agent', () => {
    const { session, hook } = sessionWithHook()
    presentElectronToGoogleSignIn({ session, electronUserAgent: ELECTRON })
    expect(hook.filter).toEqual({ urls: GOOGLE_SIGN_IN_URLS })
    expect(GOOGLE_SIGN_IN_URLS).toEqual([
      'https://accounts.google.com/*',
      'https://accounts.youtube.com/*',
    ])
  })
})
