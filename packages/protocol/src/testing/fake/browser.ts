import { defineOp, type DaemonGroupFactory } from '../../engine'
import type { BrowserEndpoint, BrowserStopped } from '../../ops'

const CDP_URL = 'ws://127.0.0.1:9222/devtools/browser/fake'
const FILES_DIR = '/atlas/.atlas/browser/files'

export const fakeBrowserGroup = (): DaemonGroupFactory => () => {
  let running = false

  return {
    name: 'browser',
    ops: [
      defineOp({
        op: 'browser.ensure',
        run: () => {
          const endpoint: BrowserEndpoint = {
            cdpUrl: CDP_URL,
            reused: running,
            filesDir: FILES_DIR,
          }
          running = true
          return Promise.resolve(endpoint)
        },
      }),
      defineOp({
        op: 'browser.stop',
        run: () => {
          const stopped: BrowserStopped = { stopped: running }
          running = false
          return Promise.resolve(stopped)
        },
      }),
    ],
  }
}
