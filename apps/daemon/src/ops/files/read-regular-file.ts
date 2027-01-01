import { constants } from 'node:fs'
import { open, readFile, stat, type FileHandle } from 'node:fs/promises'

import { MAX_READ_RESULT_BYTES } from '@dltech/atlas-protocol'

type Range = { offset: number; length: number }

const MEBIBYTE = 1024 * 1024

const refusal = (args: { code: string; reason: string }): Error =>
  Object.assign(new Error(args.reason), { code: args.code })

const refuseTooLarge = (args: { path: string; size: number }): void => {
  if (args.size <= MAX_READ_RESULT_BYTES) return
  throw refusal({
    code: 'EINVAL',
    reason: `${args.path} is ${Math.ceil(args.size / MEBIBYTE)} MB, and a whole-file read stops at ${MAX_READ_RESULT_BYTES / MEBIBYTE} MB`,
  })
}

const readRangeOf = async (args: { handle: FileHandle; range: Range }): Promise<Buffer> => {
  const { handle, range } = args
  const buffer = Buffer.allocUnsafe(range.length)
  let filled = 0
  while (filled < range.length) {
    const { bytesRead } = await handle.read({
      buffer,
      offset: filled,
      length: range.length - filled,
      position: range.offset + filled,
    })
    if (bytesRead === 0) break
    filled += bytesRead
  }
  return buffer.subarray(0, filled)
}

export const readRegularFile = async (args: {
  path: string
  range?: Range | undefined
}): Promise<Buffer> => {
  const { path, range } = args
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await handle.stat()
    if (info.isDirectory()) throw refusal({ code: 'EISDIR', reason: `${path} is a directory` })
    if (!info.isFile()) {
      throw refusal({ code: 'EINVAL', reason: `${path} is not a regular file` })
    }
    if (range !== undefined) return await readRangeOf({ handle, range })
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
