import { BROWSER_ACT_DEADLINE_MS } from '@dltech/atlas-protocol'
import { type DaemonGroupFactory, defineOp } from '@dltech/atlas-protocol/engine'

import type { DaemonOpsDeps } from '../deps'
import { BROWSER_ACCOUNT, BROWSER_DIR } from './account'
import { chromiumPathOf } from './chromium'
import { SandboxBrowser } from './control/sandbox-browser'
import { confined } from './jail'
import { PodBrowser } from './pod-browser'

const START_TIMEOUT_MS = 20_000
const PROBE_TIMEOUT_MS = 5_000
const STOP_GRACE_MS = 5_000

export const browserGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  () => {
    const { chromiumPath } = deps
    const dir = deps.browserDir ?? BROWSER_DIR
    const browser = new PodBrowser({
      dir,
      env: deps.env,
      chromium:
        chromiumPath === undefined ? () => chromiumPathOf() : () => Promise.resolve(chromiumPath),
      xvfb: deps.xvfbPath ?? 'Xvfb',
      account: deps.browserAccount ?? BROWSER_ACCOUNT,
      confine: deps.browserConfinement ?? confined,
      startTimeoutMs: START_TIMEOUT_MS,
      probeTimeoutMs: PROBE_TIMEOUT_MS,
      stopGraceMs: STOP_GRACE_MS,
    })

    const sandbox = new SandboxBrowser({ pod: browser, dir, connectTimeoutMs: PROBE_TIMEOUT_MS })

    return {
      name: 'browser',
      ops: [
        defineOp({ op: 'browser.ensure', run: () => browser.ensure() }),
        defineOp({ op: 'browser.stop', run: () => browser.stop() }),
        defineOp({
          op: 'browser.act',
          deadlineMs: deps.browserActDeadlineMs ?? BROWSER_ACT_DEADLINE_MS,
          run: ({ op, ctx }) => {
            const { sessionId, input, files } = op
            return sandbox.act({ sessionId, input, files, signal: ctx.signal })
          },
        }),
      ],
      stop: () => sandbox.close(),
    }
  }
