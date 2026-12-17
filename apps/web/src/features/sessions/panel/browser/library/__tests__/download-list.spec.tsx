import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import type { Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import {
  EDownloadAction,
  EDownloadState,
  type BrowserDownload,
  type ProfileAction,
  type ProfileControls,
} from '../../profile-types'
import { DownloadList } from '../lists'
import { click, controlsOf, mount, unmount } from './harness'

const downloadOf = (over: Partial<BrowserDownload> = {}): BrowserDownload => ({
  id: 'd1',
  name: 'report.pdf',
  state: EDownloadState.Completed,
  received: 1024,
  total: 1024,
  startedAt: 1,
  canResume: false,
  ...over,
})

let root: Root | undefined
let host: HTMLElement
let actions: ProfileAction[] = []

const render = async (controls: ProfileControls) => {
  const mounted = await mount(
    <DownloadList controls={controls} onNavigate={() => undefined} address="" />,
  )
  root = mounted.root
  host = mounted.host
}

const withDownloads = (downloads: BrowserDownload[], busy = false) => {
  actions = []
  return controlsOf({ downloads, busy }, actions)
}

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
})

afterAll(async () => unregisterDom())

beforeEach(() => {
  document.body.replaceChildren()
})

afterEach(async () => {
  if (root !== undefined) await unmount(root)
  root = undefined
})

describe('the downloads list', () => {
  it('shows the progress of a running download and pauses it', async () => {
    await render(withDownloads([downloadOf({ state: EDownloadState.Progressing, received: 512 })]))
    expect(host.textContent).toContain('report.pdf')
    expect(host.textContent).toContain('50%')
    expect(host.querySelector('[data-slot="progress"]')).not.toBeNull()
    await click(host.querySelector('[aria-label="Pause report.pdf"]'))
    expect(actions).toEqual([{ kind: 'download', id: 'd1', action: EDownloadAction.Pause }])
  })

  it('resumes a paused download instead of pausing it', async () => {
    await render(withDownloads([downloadOf({ state: EDownloadState.Paused, canResume: true })]))
    expect(host.querySelector('[aria-label="Pause report.pdf"]')).toBeNull()
    await click(host.querySelector('[aria-label="Resume report.pdf"]'))
    expect(actions).toEqual([{ kind: 'download', id: 'd1', action: EDownloadAction.Resume }])
  })

  it('cancels a running download and never offers to remove it yet', async () => {
    await render(withDownloads([downloadOf({ state: EDownloadState.Progressing })]))
    expect(host.querySelector('[aria-label="Remove report.pdf"]')).toBeNull()
    await click(host.querySelector('[aria-label="Cancel report.pdf"]'))
    expect(actions).toEqual([{ kind: 'download', id: 'd1', action: EDownloadAction.Cancel }])
  })

  it('reveals, then removes a finished download that has a file', async () => {
    await render(withDownloads([downloadOf({ path: '/Users/dennis/Downloads/report.pdf' })]))
    expect(host.querySelector('[data-slot="progress"]')).toBeNull()
    await click(host.querySelector('[aria-label="Show report.pdf in Finder"]'))
    await click(host.querySelector('[aria-label="Remove report.pdf"]'))
    expect(actions).toEqual([
      { kind: 'download', id: 'd1', action: EDownloadAction.Reveal },
      { kind: 'download', id: 'd1', action: EDownloadAction.Remove },
    ])
  })

  it('lets you resume or cancel an interruption that is still in flight', async () => {
    await render(
      withDownloads([
        downloadOf({
          state: EDownloadState.Interrupted,
          canResume: true,
          received: 512,
        }),
      ]),
    )
    expect(host.querySelector('[data-slot="progress"]')).not.toBeNull()
    expect(host.querySelector('[aria-label="Remove report.pdf"]')).toBeNull()
    await click(host.querySelector('[aria-label="Resume report.pdf"]'))
    await click(host.querySelector('[aria-label="Cancel report.pdf"]'))
    expect(actions).toEqual([
      { kind: 'download', id: 'd1', action: EDownloadAction.Resume },
      { kind: 'download', id: 'd1', action: EDownloadAction.Cancel },
    ])
  })

  it('offers only removal for an interruption that ended', async () => {
    await render(withDownloads([downloadOf({ state: EDownloadState.Interrupted })]))
    expect(host.querySelector('[aria-label="Resume report.pdf"]')).toBeNull()
    expect(host.querySelector('[aria-label="Cancel report.pdf"]')).toBeNull()
    expect(host.querySelector('[aria-label="Remove report.pdf"]')).not.toBeNull()
  })

  it('offers no reveal and a removal when there is no file on disk', async () => {
    await render(withDownloads([downloadOf({ path: undefined })]))
    expect(host.querySelector('[aria-label="Show report.pdf in Finder"]')).toBeNull()
    expect(host.querySelector('[aria-label="Remove report.pdf"]')).not.toBeNull()
  })

  it('disables every action while a request is in flight', async () => {
    await render(withDownloads([downloadOf({ state: EDownloadState.Progressing })], true))
    const pause = host.querySelector<HTMLButtonElement>('[aria-label="Pause report.pdf"]')
    expect(pause?.disabled).toBe(true)
  })

  it('teaches the empty state', async () => {
    await render(withDownloads([]))
    expect(host.textContent).toContain('No downloads yet')
  })

  it('shows a loading state before the first snapshot', async () => {
    await render(withDownloads([], true))
    expect(host.textContent).toContain('Loading downloads')
    expect(host.querySelector('[data-slot="spinner"]')).not.toBeNull()
  })
})
