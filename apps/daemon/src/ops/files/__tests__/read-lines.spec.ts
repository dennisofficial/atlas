import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { EFileContent, EScan, EStop } from '@dltech/atlas-core'
import type { ReadLinesResult } from '@dltech/atlas-protocol'

import { readLines } from '../read-lines'

const LINE_COUNT = 500_000

const lineOf = (number: number): string => `${number} é ${'x'.repeat(60)}`

let root = ''
let log = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'read-lines-'))
  log = join(root, 'test.log')
  const lines = Array.from({ length: LINE_COUNT }, (_, index) => lineOf(index + 1))
  await writeFile(log, `${lines.join('\n')}\n`)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const read = (args: {
  path: string
  firstLine?: number
  limit?: number
  signal?: AbortSignal
}): Promise<ReadLinesResult> =>
  readLines({
    op: {
      op: 'readLines',
      path: args.path,
      firstLine: args.firstLine ?? 1,
      limit: args.limit ?? 2_000,
    },
    signal: args.signal ?? new AbortController().signal,
  })

describe('readLines', () => {
  it('answers with only the lines asked for, from the start or deep in a large log', async () => {
    for (const firstLine of [1, 267_440, LINE_COUNT - 39]) {
      const result = await read({ path: log, firstLine, limit: 40 })

      expect(result.stat.size).toBeGreaterThan(30 * 1024 * 1024)
      if (result.content.kind !== EFileContent.Text) throw new Error('not read as text')
      if (result.content.scan.kind !== EScan.Selected) throw new Error('nothing was selected')
      expect(result.content.scan.lines).toEqual(
        Array.from({ length: 40 }, (_, index) => lineOf(firstLine + index)),
      )
      expect(JSON.stringify(result).length).toBeLessThan(5_000)
    }
  })

  it('reads a proc file, which reports no size', async () => {
    const { content } = await read({ path: '/proc/self/status', limit: 1 })

    expect(content).toMatchObject({
      kind: EFileContent.Text,
      scan: { kind: EScan.Selected, stop: EStop.LineLimit },
    })
  })

  it('answers with the head of a binary file, and never its body', async () => {
    const path = join(root, 'blob.bin')
    await writeFile(path, Buffer.alloc(3 * 1024 * 1024))

    const { content } = await read({ path })

    if (content.kind !== EFileContent.NotText) throw new Error('read as text')
    expect(Buffer.from(content.head, 'base64')).toHaveLength(4096)
  })

  it('reports a directory, and a pipe nobody writes to, without blocking', async () => {
    const pipe = join(root, 'never-written')
    execFileSync('mkfifo', [pipe])

    expect((await read({ path: pipe })).content).toEqual({ kind: EFileContent.NotAFile })
    const directory = await read({ path: root })
    expect(directory.stat.isDirectory).toBe(true)
    expect(directory.content).toEqual({ kind: EFileContent.NotAFile })
  })

  it('fails on a missing path and stops when the call is cancelled', async () => {
    await expect(read({ path: join(root, 'none') })).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(read({ path: log, signal: AbortSignal.abort() })).rejects.toThrow()
  })
})
