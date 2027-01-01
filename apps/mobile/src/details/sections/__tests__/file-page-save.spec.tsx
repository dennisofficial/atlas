import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { ContextMirrorFile, FileContent } from '@dltech/atlas-protocol'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  alerts,
  downloads,
  expoFileSystemMock,
  expoRouterMock,
  reactNativeMock,
  resetNativeRecords,
  shared,
  uiNativeMock,
} from '../../../thread/__tests__/react-native-mock'

const downloadCalls: unknown[] = []
let mirrored: ContextMirrorFile
let workspace: FileContent
let refusal: Error | undefined

const api = {
  contextMirror: { read: { query: async () => ({ file: mirrored }) } },
  files: {
    read: { query: async () => ({ file: workspace }) },
    download: {
      mutate: async (args: unknown) => {
        downloadCalls.push(args)
        if (refusal !== undefined) throw refusal
        return { name: 'data.bin', size: 9, downloadUrl: 'https://files.example/w?download=1' }
      },
    },
  },
  composerUploads: {
    preview: {
      query: async () => ({
        file: { type: 'text', path: 'notes.txt', content: 'x', truncated: false, bytes: 1 },
        pathname: 'composer-uploads/notes',
      }),
    },
    download: {
      mutate: async (args: unknown) => {
        downloadCalls.push(args)
        return { found: true, downloadUrl: 'https://files.example/s?download=1' }
      },
    },
  },
}

const Nothing = () => null
const Plain = ({ children }: { children?: ReactNode }) => createElement('div', null, children)

mock.module('react-native', reactNativeMock)
mock.module('expo-file-system', expoFileSystemMock)
mock.module('@dltech/atlas-ui-native', uiNativeMock)
mock.module('expo', () => ({ useEventListener: () => undefined }))
mock.module('expo-video', () => ({ useVideoPlayer: () => ({}), VideoView: Plain }))
mock.module('expo-image', () => ({ Image: Nothing }))
mock.module('expo-web-browser', () => ({
  openAuthSessionAsync: async () => ({ type: 'cancel' }),
  openBrowserAsync: async () => undefined,
}))
mock.module('expo-clipboard', () => ({ setStringAsync: async () => true }))
mock.module('expo-router', () => ({
  ...expoRouterMock(),
  router: { push: () => undefined },
  useFocusEffect: () => undefined,
}))
mock.module('../../../thread/photos/open-photo', () => ({
  openGallery: () => 'gallery',
  openPhoto: () => undefined,
}))
mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const { ContextFilePage } = await import('../context-file-page')
const { SnapshotFilePage } = await import('../snapshot-file-page')

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

beforeEach(() => {
  resetNativeRecords()
  downloadCalls.length = 0
  refusal = undefined
})

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))

const mount = async (element: ReactNode) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(element))
  await settle()
  const save = () => host.querySelector<HTMLButtonElement>('button[aria-label="Save"]')
  return {
    host,
    save,
    tapSave: async () => {
      await act(async () => save()?.click())
      await settle()
    },
    unmount: () => act(async () => root.unmount()),
  }
}

const contextPage = (path: string) => createElement(ContextFilePage, { sessionId: 's1', path })

const workspacePage = createElement(ContextFilePage, {
  sessionId: 's1',
  path: 'out/data.bin',
  checkoutId: 'c1',
})

const reference = {
  path: 'out/demo.pdf',
  mime: 'application/pdf',
  bytes: 9,
  url: 'https://files.example/view',
  downloadUrl: 'https://files.example/c?download=1',
}

describe('the Save action of a file page', () => {
  it('saves a mirrored file of any kind under its real name', async () => {
    const files: ContextMirrorFile[] = [
      { type: 'binary', ...reference },
      { type: 'audio', ...reference },
      { type: 'video', ...reference },
      { type: 'image', ...reference },
      {
        type: 'text',
        path: reference.path,
        content: 'x',
        truncated: true,
        bytes: 9,
        downloadUrl: reference.downloadUrl,
      },
    ]
    for (const file of files) {
      resetNativeRecords()
      mirrored = file
      const mounted = await mount(contextPage(reference.path))
      await mounted.tapSave()

      expect(downloads[0]?.url).toBe(reference.downloadUrl)
      expect(downloads[0]?.uri.endsWith('/demo.pdf')).toBe(true)
      expect(shared).toHaveLength(1)
      await mounted.unmount()
    }
  })

  it('keeps Open beside a file with no preview', async () => {
    mirrored = { type: 'binary', ...reference }
    const mounted = await mount(contextPage(reference.path))

    expect(mounted.host.querySelector('button[aria-label="Open"]')).not.toBeNull()
    expect(mounted.save()).not.toBeNull()
    await mounted.unmount()
  })

  it('has nothing to save while a file is not mirrored', async () => {
    mirrored = { type: 'pending', path: reference.path }
    const mounted = await mount(contextPage(reference.path))

    expect(mounted.save()).toBeNull()
    await mounted.unmount()
  })

  it('saves a workspace file whose preview was refused', async () => {
    workspace = { type: 'refused', path: 'out/data.bin', reason: 'this file is binary' }
    const mounted = await mount(workspacePage)
    expect(mounted.host.textContent).toContain('File unavailable')

    await mounted.tapSave()

    expect(downloadCalls).toEqual([{ sessionId: 's1', path: 'out/data.bin', checkoutId: 'c1' }])
    expect(downloads[0]?.url).toBe('https://files.example/w?download=1')
    expect(downloads[0]?.uri.endsWith('/data.bin')).toBe(true)
    await mounted.unmount()
  })

  it('says why a workspace file could not be saved', async () => {
    workspace = { type: 'refused', path: 'out/data.bin', reason: 'this file is too large' }
    refusal = new Error('this file is over the 100 MB download limit')
    const mounted = await mount(workspacePage)
    await mounted.tapSave()

    expect(alerts).toEqual([
      { title: 'Save failed', message: 'this file is over the 100 MB download limit' },
    ])
    expect(shared).toEqual([])
    await mounted.unmount()
  })

  it('saves the stored copy of a snapshot under its name', async () => {
    const mounted = await mount(
      createElement(SnapshotFilePage, {
        sessionId: 's1',
        snapshot: { uploadId: 'up-1', name: 'notes.txt' },
      }),
    )
    await mounted.tapSave()

    expect(downloadCalls).toEqual([
      { threadId: 's1', pathname: 'composer-uploads/notes', forceDownload: true },
    ])
    expect(downloads[0]?.uri.endsWith('/notes.txt')).toBe(true)
    expect(mounted.host.querySelector('button[aria-label="Download"]')).toBeNull()
    await mounted.unmount()
  })
})
