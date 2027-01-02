import { join } from 'node:path'

export { BROWSER_SPEC_ENV, type BrowserSpec } from '../ops/browser/__tests__/browser-daemon'
export { chromeInstalled, chromium, realPodBrowser } from '../ops/browser/__tests__/real-chrome-rig'
export { startSite, type Site } from '../ops/browser/__tests__/sandbox-site'

export const BROWSER_SPEC_DAEMON = join(
  import.meta.dir,
  '../ops/browser/__tests__/browser-daemon.ts',
)
