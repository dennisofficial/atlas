import { statSync } from 'node:fs'
import { mkdir, open, unlink, type FileHandle } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { inlineData, type Attachment } from '@dltech/atlas-core'

import { fileSourceOf, signedUrlOf } from './attachment-download-store'
import { downloadsDirectoryOf, numberedName, saveNameOf } from './save-target'

const MAX_NAMESAKES = 1000

export type SaveEnvironment = {
  home: string
  env: Readonly<Record<string, string | undefined>>
  platform: NodeJS.Platform
  fetch: (url: string) => Promise<Response>
}

export const defaultSaveEnvironment = (): SaveEnvironment => ({
  home: homedir(),
  env: process.env,
  platform: process.platform,
  fetch: (url) => fetch(url),
})

export const isSavable = (attachment: Attachment): boolean =>
  inlineData(attachment) !== undefined || fileSourceOf(attachment) !== undefined

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const isTaken = (failure: unknown): boolean =>
  failure instanceof Error && 'code' in failure && failure.code === 'EEXIST'

const claimFile = async (args: {
  directory: string
  name: string
}): Promise<{ path: string; handle: FileHandle }> => {
  for (let index = 0; index < MAX_NAMESAKES; index += 1) {
    const path = join(args.directory, numberedName({ name: args.name, index }))
    try {
      return { path, handle: await open(path, 'wx') }
    } catch (failure) {
      if (!isTaken(failure)) throw failure
    }
  }
  throw new Error(`too many files are already named ${args.name}`)
}

const writeAll = async (args: {
  handle: FileHandle
  content: Buffer | ReadableStream<Uint8Array> | null
}): Promise<void> => {
  if (args.content === null) return
  if (Buffer.isBuffer(args.content)) {
    await args.handle.writeFile(args.content)
    return
  }
  const reader = args.content.getReader()
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) return
    await args.handle.writeFile(chunk.value)
  }
}

const contentOf = async (args: {
  attachment: Attachment
  environment: SaveEnvironment
}): Promise<Buffer | ReadableStream<Uint8Array> | null> => {
  const data = inlineData(args.attachment)
  if (data !== undefined) return Buffer.from(data, 'base64')
  const source = fileSourceOf(args.attachment)
  if (source === undefined) throw new Error('there is nothing to download')
  const response = await args.environment.fetch(await signedUrlOf(source))
  if (response.ok) return response.body
  await response.body?.cancel()
  throw new Error(`the download failed with status ${response.status}`)
}

export const saveAttachment = async (args: {
  attachment: Attachment
  environment: SaveEnvironment
}): Promise<string> => {
  const { attachment, environment } = args
  const content = await contentOf({ attachment, environment })
  const directory = downloadsDirectoryOf({ ...environment, isDirectory })
  await mkdir(directory, { recursive: true })
  const { path, handle } = await claimFile({ directory, name: saveNameOf(attachment) })
  try {
    await writeAll({ handle, content })
    await handle.close()
    return path
  } catch (failure) {
    await handle.close().catch(() => undefined)
    await unlink(path).catch(() => undefined)
    throw failure
  }
}
