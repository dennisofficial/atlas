import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { ContextMirrorFile } from '@dltech/atlas-protocol'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock, spyOn } from 'bun:test'
import { act, createElement } from 'react'
import {
  reactNativeMock,
  uiNativeMock,
  expoFileSystemMock,
} from '../../__tests__/react-native-mock'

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

mock.module('react-native', reactNativeMock)

mock.module('expo-file-system', expoFileSystemMock)

mock.module('@dltech/atlas-ui-native', uiNativeMock)

mock.module('expo-image', () => ({
  Image: ({ source }: { source: { uri: string } }) => {
    loaded.push(source.uri)
    return null
  },
}))

const played: string[] = []
const listeners = new Map<string, (payload: Record<string, unknown>) => void>()
const player = { currentTime: 0, playing: false, play: () => undefined }

mock.module('expo', () => ({
  useEventListener: (
    _emitter: unknown,
    name: string,
    listener: (payload: Record<string, unknown>) => void,
  ) => void listeners.set(name, listener),
}))

mock.module('expo-video', () => ({
  useVideoPlayer: (url: string) => {
    if (played.at(-1) !== url) played.push(url)
    return player
  },
  VideoView: ({ accessibilityLabel }: { accessibilityLabel: string }) =>
    createElement('video', { 'aria-label': accessibilityLabel }),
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

  const signedUrlOf = (signature: number) => `https://files.example/clip.mp4?sig=${signature}`

  const videoOf = (signature: number): ContextMirrorFile => ({
    type: 'video',
    path: PATH,
    mime: 'video/mp4',
    bytes: 10,
    url: signedUrlOf(signature),
    downloadUrl: 'https://files.example/clip.mp4?download=1',
  })

  const fire = async (name: string, payload: Record<string, unknown>) =>
    act(async () => {
      listeners.get(name)?.(payload)
      await Promise.resolve()
    })

  it('plays a video, and keeps the player when a turn end signs its url again', async () => {
    played.length = 0
    current = videoOf(1)
    const mounted = await mount('0:0')
    const video = mounted.host.querySelector('video')
    expect(video?.getAttribute('aria-label')).toBe('choose.png')

    current = videoOf(2)
    await mounted.render('0:1')

    expect(mounted.host.querySelector('video')).toBe(video)
    expect(played).toEqual([signedUrlOf(1)])
    await mounted.unmount()
  })

  it('signs an expired video again once, then says it could not play', async () => {
    played.length = 0
    current = videoOf(1)
    const mounted = await mount('0:0')
    current = videoOf(3)
    player.currentTime = 7
    await fire('statusChange', { status: 'error' })
    expect(played.at(-1)).toBe(signedUrlOf(3))

    player.currentTime = 0
    await fire('sourceLoad', { availableVideoTracks: [{ size: { width: 640, height: 360 } }] })
    expect(player.currentTime).toBe(7)

    await fire('statusChange', { status: 'error' })
    await fire('statusChange', { status: 'error' })
    expect(mounted.host.querySelector('video')).toBeNull()
    expect(mounted.host.textContent).toBe('Video could not playSave')
    await mounted.unmount()
  })

  const LOADED = { availableVideoTracks: [{ size: { width: 640, height: 360 } }] }

  const stall = async (args: { refused: boolean }) => {
    played.length = 0
    const status = args.refused ? 403 : 206
    const probe = spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(async () => new Response('x', { status }), { preconnect: () => undefined }),
    )
    current = videoOf(1)
    const mounted = await mount('0:0')
    await fire('sourceLoad', LOADED)
    current = videoOf(4)
    await fire('playingChange', { isPlaying: true })
    player.currentTime = 42
    await fire('statusChange', { status: 'loading' })
    await fire('playingChange', { isPlaying: false })
    return { mounted, probe }
  }

  afterEach(() => {
    mock.restore()
  })

  it('signs a stalled video again when storage refuses its url, and plays on', async () => {
    let plays = 0
    player.play = () => void (plays += 1)
    const { mounted } = await stall({ refused: true })
    expect(played).toEqual([signedUrlOf(1), signedUrlOf(4)])

    player.currentTime = 0
    await fire('sourceLoad', LOADED)
    expect(player.currentTime).toBe(42)
    expect(plays).toBe(1)
    await mounted.unmount()
  })

  it('leaves a video that is only buffering alone', async () => {
    const { mounted, probe } = await stall({ refused: false })
    expect(probe.mock.calls.map(([url]) => url)).toEqual([signedUrlOf(1)])
    expect(played).toEqual([signedUrlOf(1)])
    await mounted.unmount()
  })
})
