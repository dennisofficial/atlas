import { constants } from 'node:fs'
import { open, readFile, stat, type FileHandle } from 'node:fs/promises'

import { MAX_WHOLE_READ_BYTES } from '@dltech/atlas-protocol'

const MEBIBYTE = 1024 * 1024

const refusal = (args: { code: string; reason: string }): Error =>
  Object.assign(new Error(args.reason), { code: args.code })

const refuseTooLarge = (args: { path: string; size: number }): void => {
  if (args.size <= MAX_WHOLE_READ_BYTES) return
  throw refusal({
    code: 'EINVAL',
    reason: `${args.path} is ${Math.ceil(args.size / MEBIBYTE)} MB, and a whole-file read stops at ${MAX_WHOLE_READ_BYTES / MEBIBYTE} MB`,
  })
}

export const openWithoutBlocking = (path: string): Promise<FileHandle> =>
  open(path, constants.O_RDONLY | constants.O_NONBLOCK)

export const readRegularFile = async (args: { path: string }): Promise<Buffer> => {
  const { path } = args
  const handle = await openWithoutBlocking(path)
  try {
    const info = await handle.stat()
    if (info.isDirectory()) throw refusal({ code: 'EISDIR', reason: `${path} is a directory` })
    if (!info.isFile()) {
      throw refusal({ code: 'EINVAL', reason: `${path} is not a regular file` })
    }
    refuseTooLarge({ path, size: info.size })
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

export const readTextFile = async (args: { path: string }): Promise<string> => {
  const { size } = await stat(args.path)
  refuseTooLarge({ path: args.path, size })
  return await readFile(args.path, 'utf8')
}
