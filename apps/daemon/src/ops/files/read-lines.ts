import type { Stats } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'

import {
  EFileContent,
  FILE_HEAD_BYTES,
  isTextHead,
  LineScanner,
  type LineRange,
} from '@dltech/atlas-core'
import type { ReadLinesOp, ReadLinesResult, StatResult } from '@dltech/atlas-protocol'

import { openWithoutBlocking } from './read-regular-file'

const CHUNK_BYTES = 1024 * 1024

export const statResultOf = (info: Stats): StatResult => ({
  size: info.size,
  mode: info.mode,
  mtimeMs: info.mtimeMs,
  isFile: info.isFile(),
  isDirectory: info.isDirectory(),
})

const contentOf = async (args: {
  handle: FileHandle
  range: LineRange
  signal: AbortSignal
}): Promise<ReadLinesResult['content']> => {
  const scanner = new LineScanner(args.range)
  const buffer = Buffer.allocUnsafe(CHUNK_BYTES)
  for (let position = 0; ; ) {
    args.signal.throwIfAborted()
    const { bytesRead } = await args.handle.read({ buffer, position })
    if (bytesRead === 0) return { kind: EFileContent.Text, scan: scanner.end() }
    const chunk = buffer.subarray(0, bytesRead)
    const head = chunk.subarray(0, FILE_HEAD_BYTES)
    if (position === 0 && !isTextHead(head)) {
      return { kind: EFileContent.NotText, head: head.toString('base64') }
    }
    const selected = scanner.push(chunk)
    if (selected !== undefined) return { kind: EFileContent.Text, scan: selected }
    position += bytesRead
  }
}

export const readLines = async (args: {
  op: ReadLinesOp
  signal: AbortSignal
}): Promise<ReadLinesResult> => {
  const handle = await openWithoutBlocking(args.op.path)
  try {
    const info = await handle.stat()
    const stat = statResultOf(info)
    if (!info.isFile()) return { stat, content: { kind: EFileContent.NotAFile } }
    return { stat, content: await contentOf({ handle, range: args.op, signal: args.signal }) }
  } finally {
    await handle.close()
  }
}
