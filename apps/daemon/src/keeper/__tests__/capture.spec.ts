import { mkdtempSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import { captureOf, type WriteChunk } from '../capture'
import { ECaptureKind, EOutputStream } from '../protocol'

const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true })
})

const fillingAfter = (bytesBeforeFull: number): WriteChunk => {
  let calls = 0
  return (fd, bytes) => {
    calls += 1
    if (calls === 1) return writeSync(fd, bytes.subarray(0, bytesBeforeFull))
    if (calls === 2) throw Object.assign(new Error('no space left'), { code: 'ENOSPC' })
    return writeSync(fd, bytes)
  }
}

const captureInto = (args: { writeChunk: WriteChunk; reserve: boolean }) => {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-capture-'))
  directories.push(directory)
  const path = join(directory, 'output.bin')
  const reservePath = join(directory, 'reserve')
  if (args.reserve) writeFileSync(reservePath, 'held back')
  const capture = captureOf({
    spec: { kind: ECaptureKind.File, path, reservePath },
    handleFull: () => undefined,
    writeChunk: args.writeChunk,
  })
  capture.write({ stream: EOutputStream.Stdout, bytes: Buffer.from('abcdefgh') })
  capture.finish()
  return { stored: readFileSync(path, 'utf8'), counters: capture.counters() }
}

describe('a disk that fills in the middle of a write', () => {
  it('keeps each byte once after the reserve is freed', () => {
    const { stored, counters } = captureInto({ writeChunk: fillingAfter(3), reserve: true })

    expect(stored).toBe('abcdefgh')
    expect(counters).toMatchObject({ stored: 8, total: 8, lost: false })
  })

  it('counts what reached the file when there is no reserve', () => {
    const { stored, counters } = captureInto({ writeChunk: fillingAfter(3), reserve: false })

    expect(stored).toBe('abc')
    expect(counters).toMatchObject({ stored: 3, total: 8, lost: true })
  })
})
