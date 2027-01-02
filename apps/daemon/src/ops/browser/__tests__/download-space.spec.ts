import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { BrowserActed } from '@dltech/atlas-protocol'
import { browserInputSchema } from '@dltech/atlas-protocol/mac-link'

import { layoutOf } from '../account'
import { SandboxBrowser } from '../control/sandbox-browser'
import { chromeInstalled, realPodBrowser } from './real-chrome-rig'
import { LARGE_BYTES, startDownloadSite, type DownloadSite } from './download-site'

const MIB = 2 ** 20
const RESERVE = 4 * MIB

describe.skipIf(!chromeInstalled)('downloads of the sandbox Chrome', () => {
  let dir = ''
  let files = ''
  let site: DownloadSite
  let sandbox: SandboxBrowser
  let free = 0

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'atlas-sandbox-downloads-'))
    files = layoutOf(dir).files
    site = await startDownloadSite()
    sandbox = new SandboxBrowser({
      pod: realPodBrowser(dir),
      dir,
      connectTimeoutMs: 5_000,
      downloadSpace: { reserveBytes: RESERVE, freeBytes: () => free },
    })
  })

  afterAll(async () => {
    await sandbox.close()
    await realPodBrowser(dir).stop()
    await site.stop()
    await rm(dir, { recursive: true, force: true })
  })

  const act = (input: Record<string, unknown>, sessionId = 'session'): Promise<BrowserActed> =>
    sandbox.act({
      sessionId,
      input: browserInputSchema.parse(input),
      signal: new AbortController().signal,
    })

  const opened = async (): Promise<string> => {
    const result = await act({ action: 'open', url: site.url('/next') })
    return result.tabId!
  }

  const saved = async (): Promise<string[]> => {
    const entries = await readdir(files, { withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
  }

  const until = async (settled: () => Promise<boolean>): Promise<void> => {
    for (let attempt = 0; attempt < 60 && !(await settled()); attempt += 1) await Bun.sleep(50)
  }

  const download = async (args: { tabId: string; path: string }): Promise<string> => {
    const url = site.url(args.path)
    const first = await act({ action: 'navigate', tabId: args.tabId, url })
    await Bun.sleep(600)
    const next = await act({ action: 'eval', tabId: args.tabId, script: '1' })
    return `${first.message}\n${next.message}`
  }

  it('stops a download that would eat into the reserve, removes it and says why once', async () => {
    free = 32 * MIB
    const tabId = await opened()

    const told = await download({ tabId, path: '/endless' })
    await until(async () => (await saved()).length === 0)

    expect(told).toContain(
      'big.bin was stopped and not saved: it is 64.0 MB, the sandbox disk has 32.0 MB free and Atlas keeps 4.0 MB of that free.',
    )
    expect(await saved()).toEqual([])
    expect((await act({ action: 'eval', tabId, script: '2' })).message).toBe('Eval returned: 2')
  }, 30_000)

  it('tells only the session of the tab, and not with a screenshot', async () => {
    free = 32 * MIB
    const tabId = await opened()
    const later = `setTimeout(() => { location.href = '${site.url('/endless')}' }, 300)`
    await act({ action: 'eval', tabId, script: later })
    await Bun.sleep(900)

    const shot = await act({ action: 'screenshot', tabId })
    const others = await act({ action: 'tabs' }, 'another')
    const mine = await act({ action: 'tabs' })

    expect(`${shot.message}${others.message}`).not.toContain('big.bin')
    expect(mine.message).toContain('big.bin was stopped and not saved')
  }, 30_000)

  it('stops every download when the disk is already inside the reserve', async () => {
    free = 2 * MIB
    const tabId = await opened()

    const told = await download({ tabId, path: '/large' })
    await until(async () => (await saved()).length === 0)

    expect(told).toContain('large.bin was stopped and not saved')
    expect(await saved()).toEqual([])
  }, 30_000)

  it('removes the partial file of a transfer that broke', async () => {
    free = 1024 * MIB
    const tabId = await opened()

    await download({ tabId, path: '/broken' })
    await until(async () => (await saved()).length === 0)

    expect(await saved()).toEqual([])
  }, 30_000)

  it('saves a large download that fits', async () => {
    free = 1024 * MIB
    const tabId = await opened()

    const told = await download({ tabId, path: '/large' })
    await until(async () => (await saved()).includes('large.bin'))

    expect(told).not.toContain('stopped')
    expect((await stat(join(files, 'large.bin'))).size).toBe(LARGE_BYTES)
  }, 30_000)
})
