import { existsSync } from 'node:fs'

import { BROWSER_ACCOUNT } from '../account'
import { chromiumPathOf } from '../chromium'
import { confined } from '../jail'
import { PodBrowser } from '../pod-browser'

export const chromium = await chromiumPathOf().catch(() => undefined)

export const chromeInstalled =
  chromium !== undefined &&
  existsSync(chromium) &&
  Bun.which('Xvfb') !== null &&
  process.getuid?.() === 0

export const realPodBrowser = (dir: string): PodBrowser =>
  new PodBrowser({
    dir,
    env: process.env,
    chromium: () => Promise.resolve(chromium!),
    xvfb: 'Xvfb',
    account: BROWSER_ACCOUNT,
    confine: confined,
    startTimeoutMs: 20_000,
    probeTimeoutMs: 5_000,
    stopGraceMs: 5_000,
  })
