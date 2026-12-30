import { describe, expect, test } from 'bun:test'

import { chromeUserAgentOf, presentAsChrome } from '../pane-user-agent.js'

const PLATFORM =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)'
const CHROME = `${PLATFORM} Chrome/156.0.0.0 Safari/537.36`

describe('the user agent of a browser pane', () => {
  test('drops the app and Electron names that sites reject as an unsupported browser', () => {
    const packaged = `${PLATFORM} @dltech/atlas-mac/2.102.4 Chrome/156.0.8078.100 Electron/45.3.2 Safari/537.36`
    expect(chromeUserAgentOf(packaged)).toBe(CHROME)
  })

  test('drops an app name that contains spaces', () => {
    const named = `${PLATFORM} Atlas Mac/2.0.0 Chrome/156.0.8078.100 Electron/45.3.2 Safari/537.36`
    expect(chromeUserAgentOf(named)).toBe(CHROME)
  })

  test('leaves a Chrome user agent as it is', () => {
    expect(chromeUserAgentOf(CHROME)).toBe(CHROME)
  })

  test('applies to the whole app, so a popup gets it on its first request', () => {
    const app = {
      userAgentFallback: `${PLATFORM} @dltech/atlas-mac/2.102.4 Chrome/156.0.8078.100 Electron/45.3.2 Safari/537.36`,
    }
    presentAsChrome(app)
    expect(app.userAgentFallback).toBe(CHROME)
  })
})
