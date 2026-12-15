import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { ContextMirrorFile } from '@dltech/atlas-protocol'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode, useEffect } from 'react'

const PATH = 'artifacts/choose.png'
const IMAGE_URL = 'https://files.example/choose.png'

let current: ContextMirrorFile | undefined
const reads: string[] = []
const loaded: string[] = []

const api = {
  contextMirror: {
    read: {
      query: async (args: { sessionId: string; path: string }) => {
        reads.push(args.path)
        return { file: current }
      },
    },
  },
}

type TLayoutEvent = { nativeEvent: { layout: { width: number; height: number } } }

mock.module('react-native', () => ({
  AppState: {
    addEventListener: () => ({ remove: () => undefined }),
    currentState: 'active',
  },
  Pressable: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  View: ({
    children,
    onLayout,
  }: {
    children?: ReactNode
    onLayout?: (event: TLayoutEvent) => void
  }) => {
    useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { width: 300, height: 300 } } })
    }, [onLayout])
    return createElement('div', null, children)
  },
}))

mock.module('@dltech/atlas-ui-native', () => ({
  ETextRole: { Sm: 'sm' },
  ETextTone: { Muted: 'muted' },
  Spinner: () => null,
  Text: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
  useTheme: () => ({ foreground: '#000000', mutedForeground: '#888888' }),
  withAlpha: () => 'transparent',
}))

mock.module('expo-image', () => ({
  Image: ({ source }: { source: { uri: string } }) => {
    loaded.push(source.uri)
    return null
  },
}))

mock.module('../../photos/open-photo', () => ({
  openGallery: () => 'gallery',
  openPhoto: () => undefined,
}))
mock.module('../../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

const { ContextMarkdownImage } = await import('../markdown-image')
const { usePublishContextRefreshKey } = await import(
  '../../../details/sections/use-context-refresh-key'
)

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const mount = async (refreshKey: string) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const Probe = ({ refreshKey }: { refreshKey: string }) => {
    usePublishContextRefreshKey({ sessionId: 's1', refreshKey })
    return createElement(ContextMarkdownImage, {
      sessionId: 's1',
      path: PATH,
      alt: 'choose.png',
      galleryId: 'gallery',
    })
  }
  const settle = async () => act(async () => void (await Promise.resolve()))
  await act(async () => root.render(createElement(Probe, { refreshKey })))
  await settle()
  return {
    host,
    render: async (key: string) => {
      await act(async () => root.render(createElement(Probe, { refreshKey: key })))
      await settle()
    },
    unmount: async () => act(async () => root.unmount()),
  }
}

describe('ContextMarkdownImage', () => {
  it('stays pending while the file is pending, then shows it after the feed refreshes', async () => {
    current = { type: 'pending', path: PATH }
    const mounted = await mount('0:0')

    expect(reads).toContain(PATH)
    expect(loaded).toEqual([])
    expect(mounted.host.textContent).toBe('')

    current = {
      type: 'image',
      path: PATH,
      mime: 'image/png',
      bytes: 10,
      url: IMAGE_URL,
      downloadUrl: IMAGE_URL,
    }
    await mounted.render('1:0')

    expect(loaded).toEqual([IMAGE_URL])
    expect(mounted.host.textContent).toBe('')
    await mounted.unmount()
  })
})
