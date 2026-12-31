import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { applyAttachmentDownloadSession } from '../attachment-download-store'
import { saveAttachment } from '../save-attachment'
import { requestSave } from '../save-attachment-store'
import { currentNotices, dismissNotice, ENoticeTone } from '../notice-store'
import {
  capturedVideo,
  chunkedResponse,
  downloadedIn,
  environmentOf,
  inlineNote,
  removeTemporaryHomes,
  storedImage,
  temporaryHome,
} from './save-attachment-fixture'

const signing = (args: { asked?: unknown[] } = {}): void => {
  applyAttachmentDownloadSession({
    sessionId: 'session-1',
    downloadUpload: async (input) => {
      args.asked?.push(input)
      return { found: true, downloadUrl: 'https://blob/demo.mp4' }
    },
    mediaUrl: async (input) => {
      args.asked?.push(input)
      return { url: 'https://blob/chart.png' }
    },
  })
}

afterEach(() => {
  applyAttachmentDownloadSession(undefined)
  dismissNotice()
  removeTemporaryHomes()
})

describe('saveAttachment', () => {
  test('writes inline bytes without a session or a fetch', async () => {
    const home = temporaryHome({ downloads: true })
    const fetched: string[] = []
    const path = await saveAttachment({
      attachment: inlineNote,
      environment: environmentOf({
        home,
        fetch: async (url) => {
          fetched.push(url)
          return new Response('')
        },
      }),
    })
    expect(path).toBe(join(home, 'Downloads', 'note.txt'))
    expect(readFileSync(path, 'utf8')).toBe('hello')
    expect(fetched).toEqual([])
  })

  test('falls back to the home directory without a Downloads folder', async () => {
    const home = temporaryHome({ downloads: false })
    const path = await saveAttachment({
      attachment: inlineNote,
      environment: environmentOf({ home }),
    })
    expect(path).toBe(join(home, 'note.txt'))
    expect(existsSync(join(home, 'Downloads'))).toBe(false)
  })

  test('never overwrites an existing file', async () => {
    const home = temporaryHome({ downloads: true })
    writeFileSync(join(home, 'Downloads', 'note.txt'), 'mine')
    const environment = environmentOf({ home })
    await Promise.all([
      saveAttachment({ attachment: inlineNote, environment }),
      saveAttachment({ attachment: inlineNote, environment }),
    ])
    expect(downloadedIn(home)).toEqual(['note (1).txt', 'note (2).txt', 'note.txt'])
    expect(readFileSync(join(home, 'Downloads', 'note.txt'), 'utf8')).toBe('mine')
  })

  test('a captured upload is fetched by its pathname, not from the snapshot page', async () => {
    const home = temporaryHome({ downloads: true })
    const asked: unknown[] = []
    const fetched: string[] = []
    signing({ asked })
    const path = await saveAttachment({
      attachment: capturedVideo,
      environment: environmentOf({
        home,
        fetch: async (url) => {
          fetched.push(url)
          return chunkedResponse({ chunks: ['fir', 'st ', 'last'] })
        },
      }),
    })
    expect(asked).toEqual([{ threadId: 'session-1', pathname: 'a/demo.mp4' }])
    expect(fetched).toEqual(['https://blob/demo.mp4'])
    expect(readFileSync(path, 'utf8')).toBe('first last')
  })

  test('a media attachment is fetched from its signed media URL', async () => {
    const home = temporaryHome({ downloads: true })
    const asked: unknown[] = []
    signing({ asked })
    await saveAttachment({ attachment: storedImage, environment: environmentOf({ home }) })
    expect(asked).toEqual([{ sessionId: 'session-1', hash: 'b'.repeat(64) }])
    expect(downloadedIn(home)).toEqual(['chart.png'])
  })

  test('a stream that breaks midway leaves no partial file', async () => {
    const home = temporaryHome({ downloads: true })
    signing()
    const saved = saveAttachment({
      attachment: capturedVideo,
      environment: environmentOf({
        home,
        fetch: async () => chunkedResponse({ chunks: ['half'], failWith: 'connection reset' }),
      }),
    })
    await expect(saved).rejects.toThrow('connection reset')
    expect(downloadedIn(home)).toEqual([])
  })

  test('a refused download creates no file', async () => {
    const home = temporaryHome({ downloads: true })
    signing()
    const saved = saveAttachment({
      attachment: capturedVideo,
      environment: environmentOf({
        home,
        fetch: async () => new Response('denied', { status: 403 }),
      }),
    })
    await expect(saved).rejects.toThrow('status 403')
    expect(downloadedIn(home)).toEqual([])
  })
})

describe('requestSave', () => {
  test('reports the saved path with the home directory shortened', async () => {
    const home = temporaryHome({ downloads: true })
    await requestSave({ attachment: inlineNote, environment: environmentOf({ home }) })
    expect(currentNotices().map((notice) => notice.text)).toEqual(['saved ~/Downloads/note.txt'])
  })

  test('warns with the reason when the fetch fails', async () => {
    const home = temporaryHome({ downloads: true })
    signing()
    await requestSave({
      attachment: capturedVideo,
      environment: environmentOf({
        home,
        fetch: async () => {
          throw new Error('network unreachable')
        },
      }),
    })
    expect(currentNotices()).toMatchObject([
      { text: 'could not save demo.mp4: network unreachable', tone: ENoticeTone.Warn },
    ])
    expect(downloadedIn(home)).toEqual([])
  })

  test('warns when the stored file is gone', async () => {
    const home = temporaryHome({ downloads: true })
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: false }),
    })
    await requestSave({ attachment: capturedVideo, environment: environmentOf({ home }) })
    expect(currentNotices()[0]?.text).toBe('could not save demo.mp4: the file is no longer stored')
  })

  test('ignores a second request while the first runs, then allows another', async () => {
    const home = temporaryHome({ downloads: true })
    signing()
    const release = Promise.withResolvers<Response>()
    let fetches = 0
    const environment = environmentOf({
      home,
      fetch: () => {
        fetches += 1
        return release.promise
      },
    })
    const first = requestSave({ attachment: capturedVideo, environment })
    await requestSave({ attachment: capturedVideo, environment })
    release.resolve(new Response('bytes'))
    await first
    expect(fetches).toBe(1)
    expect(downloadedIn(home)).toEqual(['demo.mp4'])

    await requestSave({ attachment: capturedVideo, environment: environmentOf({ home }) })
    expect(downloadedIn(home)).toEqual(['demo (1).mp4', 'demo.mp4'])
  })
})
