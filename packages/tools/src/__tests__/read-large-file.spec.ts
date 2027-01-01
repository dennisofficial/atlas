import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { toThreadId, type FileRange } from '@dltech/atlas-core'

import { ReadTool } from '../read'
import { MAX_SCAN_BYTES, READ_WINDOW_BYTES, EScan, EStop, scanLines } from '../read-lines'
import { LocalFileSystemPort } from './support-filesystem'

const LINE_COUNT = 400_000

const lineOf = (number: number): string => `${number} é ${'x'.repeat(60)}`

class RangeRecordingFiles extends LocalFileSystemPort {
  readonly ranges: FileRange[] = []

  override async readRange(args: FileRange & { path: string }): Promise<Uint8Array> {
    this.ranges.push({ offset: args.offset, length: args.length })
    return await super.readRange(args)
  }
}

let root = ''
let path = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'atlas-read-large-'))
  path = join(root, 'test.log')
  const lines = Array.from({ length: LINE_COUNT }, (_, index) => lineOf(index + 1))
  await writeFile(path, `${lines.join('\n')}\n`)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const read = async (input: { offset?: number; limit?: number }) => {
  const files = new RangeRecordingFiles()
  const outcome = await new ReadTool({ files }).invoke({
    input: { path, ...input },
    signal: new AbortController().signal,
    idempotencyKey: 'read-large',
    projectDirectory: root,
    threadId: toThreadId('thread-1'),
  })
  if (!outcome.ok) throw new Error(outcome.reason)
  return { text: outcome.modelText ?? '', windows: files.ranges.length }
}

describe('ReadTool on a log larger than one window', () => {
  it('fetches one window for the first lines', async () => {
    const { text, windows } = await read({ limit: 40 })

    expect(text.split('\n')[39]).toBe(`40\t${lineOf(40)}`)
    expect(windows).toBe(1)
  })

  it('reaches lines deep in the file, with no line cut or lost at a window edge', async () => {
    for (const offset of [100_000, 250_000, 399_950]) {
      const { text } = await read({ offset, limit: 20 })
      const wanted = Array.from(
        { length: 20 },
        (_, index) => `${offset + index}\t${lineOf(offset + index)}`,
      )
      expect(text.split('\n').slice(0, 20)).toEqual(wanted)
    }
  })

  it('counts every line when the offset is past the end', async () => {
    const { text } = await read({ offset: LINE_COUNT + 1 })
    expect(text).toContain(`has ${LINE_COUNT} lines`)
  })
})

describe('scanLines', () => {
  const windowOf = (text: string): Uint8Array =>
    new TextEncoder().encode(text.repeat(READ_WINDOW_BYTES / text.length))

  it('stops at the scan limit instead of walking a file without end', async () => {
    const window = windowOf('abc\n')
    let fetched = 1
    const scan = await scanLines({
      firstWindow: window,
      readWindow: async () => {
        fetched += 1
        return window
      },
      firstLine: 1_000_000_000,
      limit: 1,
    })

    expect(scan.kind).toBe(EScan.TooFar)
    expect(fetched * READ_WINDOW_BYTES).toBe(MAX_SCAN_BYTES)
  })

  it('clips a line that spans windows', async () => {
    const scan = await scanLines({
      firstWindow: windowOf('aaaa'),
      readWindow: async () => new TextEncoder().encode('tail\nnext\n'),
      firstLine: 1,
      limit: 10,
    })

    if (scan.kind !== EScan.Selected) throw new Error('nothing was selected')
    expect(scan.lines.map((line) => line.length)).toEqual([2_000, 4])
    expect(scan.clipped).toBe(1)
    expect(scan.stop).toBe(EStop.EndOfFile)
  })
})
