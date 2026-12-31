import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import type { SaveEnvironment } from '../save-attachment'

const homes: string[] = []

export const inlineNote: Attachment = {
  id: 'inline:0',
  name: 'note.txt',
  mediaType: 'text/plain',
  size: 5,
  content: { store: EAttachmentStore.Inline, data: Buffer.from('hello').toString('base64') },
}

export const capturedVideo: Attachment = {
  id: 'upload:9',
  name: 'demo.mp4',
  mediaType: 'video/mp4',
  size: 6,
  source: 'file:///tmp/demo.mp4',
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: 'up-9', pathname: 'a/demo.mp4' },
}

export const storedImage: Attachment = {
  id: 'media:9',
  name: 'chart.png',
  mediaType: 'image/png',
  size: 6,
  content: { store: EAttachmentStore.Media, hash: 'b'.repeat(64) },
}

export const temporaryHome = (args: { downloads: boolean }): string => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-save-'))
  homes.push(home)
  if (args.downloads) mkdirSync(join(home, 'Downloads'))
  return home
}

export const removeTemporaryHomes = (): void => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true })
}

export const downloadedIn = (home: string): string[] => readdirSync(join(home, 'Downloads')).sort()

export const environmentOf = (args: {
  home: string
  fetch?: SaveEnvironment['fetch']
}): SaveEnvironment => ({
  home: args.home,
  env: {},
  platform: 'darwin',
  fetch: args.fetch ?? (async () => new Response('remote')),
})

export const chunkedResponse = (args: {
  chunks: readonly string[]
  failWith?: string
}): Response => {
  const pending = [...args.chunks]
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = pending.shift()
        if (chunk !== undefined) {
          controller.enqueue(new TextEncoder().encode(chunk))
          return
        }
        if (args.failWith === undefined) controller.close()
        else controller.error(new Error(args.failWith))
      },
    }),
  )
}
