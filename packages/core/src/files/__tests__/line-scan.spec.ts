import { describe, expect, it } from 'bun:test'

import {
  EScan,
  EStop,
  LineScanner,
  MAX_LINE_CHARS,
  MAX_READ_BYTES,
  type LineRange,
  type LineScan,
} from '../line-scan'

const scan = (args: { text: string; chunkBytes?: number } & Partial<LineRange>): LineScan => {
  const scanner = new LineScanner({ firstLine: args.firstLine ?? 1, limit: args.limit ?? 2_000 })
  const bytes = new TextEncoder().encode(args.text)
  const size = args.chunkBytes ?? Math.max(1, bytes.length)
  const chunk = new Uint8Array(size)
  for (let at = 0; at < bytes.length; at += size) {
    const part = bytes.subarray(at, at + size)
    chunk.set(part)
    const selected = scanner.push(chunk.subarray(0, part.length))
    if (selected !== undefined) return selected
  }
  return scanner.end()
}

const selectionOf = (found: LineScan) => {
  if (found.kind !== EScan.Selected) throw new Error('nothing was selected')
  return found
}

describe('LineScanner', () => {
  it('selects the same lines whatever the chunk size', () => {
    const text = 'un\r\ndéux 🎉\n\ntrois\nquatre'
    const whole = scan({ text })

    expect(selectionOf(whole).lines).toEqual(['un', 'déux 🎉', '', 'trois', 'quatre'])
    for (const chunkBytes of [1, 2, 3, 5, 7]) expect(scan({ text, chunkBytes })).toEqual(whole)
  })

  it('stops at the limit and names the next line', () => {
    const found = selectionOf(scan({ text: 'a\nb\nc\nd\n', firstLine: 2, limit: 2 }))

    expect(found.lines).toEqual(['b', 'c'])
    expect(found.stop).toBe(EStop.LineLimit)
    expect(found.nextLine).toBe(4)
  })

  it('reports the end of the file when the limit falls on the last line', () => {
    expect(selectionOf(scan({ text: 'a\nb\n', limit: 2 })).stop).toBe(EStop.EndOfFile)
  })

  it('counts the lines of a file that ends before the first line asked for', () => {
    expect(scan({ text: 'a\nb\n', firstLine: 9 })).toEqual({ kind: EScan.PastEnd, totalLines: 2 })
    expect(scan({ text: '' })).toEqual({ kind: EScan.PastEnd, totalLines: 0 })
  })

  it('clips a line that runs across chunks, by characters and not by bytes', () => {
    const exact = '€'.repeat(MAX_LINE_CHARS)
    const found = selectionOf(scan({ text: `${exact}\r\n${exact}€\nshort\n`, chunkBytes: 1_000 }))

    expect(found.lines).toEqual([exact, exact, 'short'])
    expect(found.clipped).toBe(1)
  })

  it('stops before the selection passes the byte limit', () => {
    const line = 'x'.repeat(1_000)
    const found = selectionOf(scan({ text: `${line}\n`.repeat(400) }))

    expect(found.stop).toBe(EStop.ByteLimit)
    expect(found.lines.length * 1_001).toBeLessThanOrEqual(MAX_READ_BYTES)
  })

  it('drops a byte order mark at the start of the file only', () => {
    expect(selectionOf(scan({ text: '\uFEFFa\n\uFEFFb\n' })).lines).toEqual(['a', '\uFEFFb'])
  })
})
