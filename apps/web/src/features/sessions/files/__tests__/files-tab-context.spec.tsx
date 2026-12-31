import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import {
  browsed,
  closeViewer,
  contextFileOf,
  EPaneOpen,
  mount,
  podCalls,
  resetFilesTabContextState,
  restoreFilesTabContextModules,
  roots,
  runningValue,
  sleepingValue,
  unmountFilesTabContextRoots,
  withOpen,
} from './files-tab-context.fixture'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  restoreFilesTabContextModules()
  await unregisterDom()
})

beforeEach(() => resetFilesTabContextState())

afterEach(async () => {
  await unmountFilesTabContextRoots()
  document.body.innerHTML = ''
  window.localStorage.clear()
})

const savedUrls = () => [...document.querySelectorAll('iframe')].map((frame) => frame.src)

describe('FilesTab context files', () => {
  it('opens a context path given relative to the context folder', async () => {
    const host = await mount(withOpen(runningValue(), 'sections/01.md', EPaneOpen.Context))

    expect(contextFileOf(host)).toBe('sections/01.md')
    expect(host.textContent).toContain('The plan')
  })

  it('says quietly that a context file is not mirrored yet', async () => {
    const host = await mount(
      withOpen(runningValue(), '$ATLAS_CONTEXT_DIR/media/long.bin', EPaneOpen.Context),
    )

    expect(contextFileOf(host)).toBe('media/long.bin')
    expect(host.textContent).toContain('Not mirrored yet')
  })

  it('opens a context file while the pod sleeps, without touching the pod', async () => {
    const host = await mount(withOpen(sleepingValue(), 'plan.md', EPaneOpen.Context))

    expect(contextFileOf(host)).toBe('plan.md')
    expect(host.textContent).toContain('The plan')
    expect(podCalls).toEqual([])
  })

  it('opens an absolute context path from a file request without holding the pod', async () => {
    const host = await mount(withOpen(runningValue(), '/atlas/home/context/plan.md'))

    expect(contextFileOf(host)).toBe('plan.md')
    expect(host.textContent).toContain('The plan')
    expect(host.textContent).not.toContain('Disconnected')
    expect(podCalls).toEqual([])
    expect(browsed).toEqual([''])
  })

  it('shows the requested context file over the disconnected panel', async () => {
    const host = await mount(withOpen(sleepingValue(), '$ATLAS_CONTEXT_DIR/plan.md'))

    expect(contextFileOf(host)).toBe('plan.md')
    expect(podCalls).toEqual([])
  })

  it('closes the viewer and leaves the tree visible', async () => {
    const host = await mount(
      withOpen(runningValue(), '$ATLAS_CONTEXT_DIR/plan.md', EPaneOpen.Context),
    )
    expect(contextFileOf(host)).toBe('plan.md')

    await closeViewer(host)

    expect(host.querySelector('[data-session-file-viewer]')).toBeNull()
    expect(host.textContent).toContain('src')
  })

  it('keeps the shown context file when the session comes back to the tab', async () => {
    await mount(withOpen(sleepingValue(), 'plan.md', EPaneOpen.Context))
    for (const root of roots) await act(async () => root.unmount())
    roots.clear()

    const again = await mount(sleepingValue())

    expect(contextFileOf(again)).toBe('plan.md')
    expect(again.textContent).toContain('The plan')
  })

  it('plays a video in the viewer and downloads it', async () => {
    const host = await mount(
      withOpen(runningValue(), '$ATLAS_CONTEXT_DIR/media/walkthrough.mp4', EPaneOpen.Context),
    )

    const video = host.querySelector('video')
    if (!(video instanceof HTMLVideoElement)) throw new Error('video element missing')
    expect(video.getAttribute('src')).toBe('https://signed.test/play')
    expect(video.hasAttribute('controls')).toBe(true)
    expect(video.getAttribute('preload')).toBe('metadata')
    const stage = video.closest('[data-media-stage]')
    expect(stage?.className).toContain('items-center')
    expect(stage?.className).toContain('justify-center')

    const download = host.querySelector('[data-context-file] header [title="Download, 7.0 KiB"]')
    if (!(download instanceof HTMLButtonElement)) throw new Error('download button missing')
    await act(async () => download.click())
    expect(savedUrls()).toEqual(['https://signed.test/download'])
  })

  it('plays audio in the viewer and downloads it', async () => {
    const host = await mount(
      withOpen(runningValue(), '$ATLAS_CONTEXT_DIR/media/note.m4a', EPaneOpen.Context),
    )

    const audio = host.querySelector('audio')
    if (!(audio instanceof HTMLAudioElement)) throw new Error('audio element missing')
    expect(audio.getAttribute('src')).toBe('https://signed.test/play')
    expect(audio.hasAttribute('controls')).toBe(true)

    const download = host.querySelector('[data-context-file] header [title="Download, 2.0 KiB"]')
    if (!(download instanceof HTMLButtonElement)) throw new Error('download button missing')
    await act(async () => download.click())
    expect(savedUrls()).toEqual(['https://signed.test/download'])
  })
})
