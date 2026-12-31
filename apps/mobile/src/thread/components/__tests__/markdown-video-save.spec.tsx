import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  alerts,
  downloads,
  expoFileSystemMock,
  reactNativeMock,
  resetNativeRecords,
  shared,
  uiNativeMock,
} from '../../__tests__/react-native-mock'

const calls: unknown[] = []
let release: () => void = () => undefined
let found = true

const gate = () =>
  new Promise<void>((resolve) => {
    release = resolve
  })

const api = {
  composerUploads: {
    download: {
      mutate: async (args: unknown) => {
        calls.push(args)
        await gate()
        return { found, downloadUrl: 'https://files.example/captured?download=1' }
      },
    },
  },
  contextMirror: {
    read: {
      query: async (args: unknown) => {
        calls.push(args)
        await gate()
        return {
          file: { type: 'video', downloadUrl: 'https://files.example/context?download=1' },
        }
      },
    },
  },
}

mock.module('react-native', reactNativeMock)
mock.module('expo-file-system', expoFileSystemMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)
mock.module('expo', () => ({ useEventListener: () => undefined }))
mock.module('expo-video', () => ({
  useVideoPlayer: () => ({ currentTime: 0, playing: false, play: () => undefined }),
  VideoView: () => createElement('video'),
}))
mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const { CapturedMarkdownVideo, ContextMarkdownVideo } = await import('../markdown-video')

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

beforeEach(() => {
  resetNativeRecords()
  calls.length = 0
  found = true
})

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))

const mount = async (element: ReactNode) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(element))
  const button = () => host.querySelector('button')
  return {
    button,
    tap: async () => {
      await act(async () => button()?.click())
    },
    unmount: () => act(async () => root.unmount()),
  }
}

const captured = createElement(CapturedMarkdownVideo, {
  url: 'https://files.example/play',
  alt: 'The new flow',
  name: 'flow.mp4',
  threadId: 't1',
  pathname: 'composer-uploads/abc',
})

describe('the Save action of a video', () => {
  it('saves a captured video under its name, and is disabled while it runs', async () => {
    const mounted = await mount(captured)
    expect(mounted.button()?.getAttribute('aria-label')).toBe('Save')

    await mounted.tap()
    expect(mounted.button()?.getAttribute('aria-label')).toBe('Saving…')
    expect(mounted.button()?.disabled).toBe(true)

    release()
    await settle()

    expect(calls).toEqual([
      { threadId: 't1', pathname: 'composer-uploads/abc', forceDownload: true },
    ])
    expect(downloads[0]?.url).toBe('https://files.example/captured?download=1')
    expect(downloads[0]?.uri.endsWith('/flow.mp4')).toBe(true)
    expect(shared).toHaveLength(1)
    expect(mounted.button()?.getAttribute('aria-label')).toBe('Save')
    expect(mounted.button()?.disabled).toBe(false)
    await mounted.unmount()
  })

  it('says why a captured video could not be saved', async () => {
    found = false
    const mounted = await mount(captured)
    await mounted.tap()
    release()
    await settle()

    expect(alerts).toEqual([{ title: 'Save failed', message: 'This file is no longer stored.' }])
    expect(shared).toEqual([])
    await mounted.unmount()
  })

  it('saves a context video from a fresh address', async () => {
    const mounted = await mount(
      createElement(ContextMarkdownVideo, {
        url: 'https://files.example/old',
        alt: '',
        sessionId: 's1',
        path: 'artifacts/demo.mp4',
      }),
    )
    await mounted.tap()
    release()
    await settle()

    expect(calls).toEqual([{ sessionId: 's1', path: 'artifacts/demo.mp4' }])
    expect(downloads[0]?.url).toBe('https://files.example/context?download=1')
    expect(downloads[0]?.uri.endsWith('/demo.mp4')).toBe(true)
    await mounted.unmount()
  })
})
