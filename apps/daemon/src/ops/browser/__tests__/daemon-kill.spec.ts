import { afterEach, describe, expect, it } from 'bun:test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { layoutOf } from '../account'
import { browserHolders, displayHolders, listProcesses } from '../processes'
import { appeared, browserRig } from './browser-rig'
import type { BrowserSpec } from './browser-daemon'
import { browsersAndDisplaysOf, startBrowserDaemon } from './daemon-harness'

describe.skipIf(process.platform !== 'linux')('a daemon that dies around a browser start', () => {
  const rig = browserRig()
  const daemons: Array<Awaited<ReturnType<typeof startBrowserDaemon>>> = []

  const daemon = async (stall?: BrowserSpec['stall']) => {
    const started = await startBrowserDaemon({
      dir: rig.dir(),
      chromium: join(rig.root(), 'chrome'),
      xvfb: join(rig.root(), 'Xvfb'),
      real: false,
      ...(stall === undefined ? {} : { stall }),
    })
    daemons.push(started)
    return started
  }

  const mode = (chrome: '' | 'silent') => writeFile(join(rig.root(), 'chrome.mode'), chrome)

  const expectOneBrowser = async (): Promise<void> => {
    const { browsers, displays } = await browsersAndDisplaysOf(rig.dir())
    expect(browsers).toHaveLength(1)
    expect(displays).toHaveLength(1)
  }

  afterEach(async () => {
    for (const started of daemons.splice(0)) await started.kill()
    const { browsers, displays } = await browsersAndDisplaysOf(rig.dir())
    for (const entry of [...browsers, ...displays]) process.kill(entry.pid, 'SIGKILL')
  })

  it.each([
    ['the display is being prepared', 'Xvfb'],
    ['the browser is not yet Chrome', 'chrome'],
  ] as const)(
    'ends with one browser when it dies while %s',
    async (_, stall) => {
      await mode('')
      const first = await daemon(stall)
      first.askToEnsure()
      await appeared(async () => {
        const processes = await listProcesses()
        const held =
          stall === 'Xvfb'
            ? displayHolders({ processes, authFile: layoutOf(rig.dir()).authFile })
            : browserHolders({ processes, profile: rig.profile() })
        return held.length > 0
      })
      await first.kill()

      const second = await daemon()
      await second.ensure()
      await Bun.sleep(2_500)

      await expectOneBrowser()
    },
    30_000,
  )

  it('ends with one browser when it dies while Chrome has not opened its port', async () => {
    await mode('silent')
    const first = await daemon()
    first.askToEnsure()
    await appeared(async () => (await rig.pidsOf('chrome.starts')).length > 0)
    await first.kill()
    await mode('')

    const second = await daemon()
    const started = await second.ensure()

    expect(started.reused).toBe(false)
    await expectOneBrowser()
  }, 30_000)

  it('reuses the one browser when it dies after the start', async () => {
    await mode('')
    const first = await daemon()
    const before = await first.ensure()
    await first.kill()

    const after = await (await daemon()).ensure()

    expect(after).toEqual({ ...before, reused: true })
    expect(await rig.pidsOf('chrome.starts')).toHaveLength(1)
    await expectOneBrowser()
  }, 30_000)
})
