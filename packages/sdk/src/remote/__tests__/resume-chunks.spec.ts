import { expect, test } from 'bun:test'
import type { UIMessageChunk } from 'ai'

import { resumeChunks } from '../resume-chunks'

const bodyOf = (parts: readonly string[]): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder()
  let index = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const part = parts[index]
      if (part === undefined) {
        controller.close()
        return
      }
      index += 1
      controller.enqueue(encoder.encode(part))
    },
  })
}

const read = async (
  parts: readonly string[],
): Promise<{ chunks: UIMessageChunk[]; resumes: string[] }> => {
  const resumes: string[] = []
  const chunks: UIMessageChunk[] = []
  const stream = resumeChunks({ body: bodyOf(parts), onResume: (id) => resumes.push(id) })
  for await (const chunk of stream) chunks.push(chunk)
  return { chunks, resumes }
}

const splitEvery = (text: string, size: number): string[] => {
  const parts: string[] = []
  for (let index = 0; index < text.length; index += size)
    parts.push(text.slice(index, index + size))
  return parts
}

const T0 = 'a1.0.0.abcdef12'
const START = `id: ${T0}\ndata: {"type":"text-start","id":"t1"}\n\n`
const DELTA = `id: ${T0}\ndata: {"type":"text-delta","id":"t1","delta":"hi"}\n\n`
const DONE = 'data: [DONE]\n\n'

test('parses frames split across byte chunks and keeps the last id', async () => {
  for (const size of [1, 2, 7, 64]) {
    const result = await read(splitEvery(`${START}${DELTA}${DONE}`, size))
    expect(result.chunks).toEqual([
      { type: 'text-start', id: 't1' },
      { type: 'text-delta', id: 't1', delta: 'hi' },
    ])
    expect(result.resumes).toEqual([T0, T0])
  }
})

test('skips comments and leaves the resume point unchanged without an id', async () => {
  const result = await read([
    ': keep-alive\n\n',
    'id: a1.3.0.abcdef12\n',
    'data: {"type":"text-start","id":"t1"}\n\n',
    'data: {"type":"text-end","id":"t1"}\n\n',
    DONE,
  ])
  expect(result.resumes).toEqual(['a1.3.0.abcdef12'])
  expect(result.chunks.map((chunk) => chunk.type)).toEqual(['text-start', 'text-end'])
})

test('ignores a malformed id and a frame with no data', async () => {
  const result = await read([
    'id: nope\ndata: {"type":"text-start","id":"t1"}\n\n',
    'id: a1.4.0.abcdef12\n\n',
    DONE,
  ])
  expect(result.resumes).toEqual(['a1.4.0.abcdef12'])
  expect(result.chunks).toEqual([{ type: 'text-start', id: 't1' }])
})

test('handles CRLF frames and a final frame without a blank line', async () => {
  const result = await read([
    'id: a1.2.0.abcdef12\r\ndata: {"type":"text-start","id":"t1"}\r\n\r\n',
    'id: a1.2.0.abcdef12\r\ndata: {"type":"text-end","id":"t1"}',
  ])
  expect(result.resumes).toEqual(['a1.2.0.abcdef12', 'a1.2.0.abcdef12'])
  expect(result.chunks.map((chunk) => chunk.type)).toEqual(['text-start', 'text-end'])
})

test('stops at DONE and drops what follows', async () => {
  const result = await read([
    `${START}${DONE}id: a1.9.0.abcdef12\ndata: {"type":"text-end","id":"t1"}\n\n`,
  ])
  expect(result.chunks).toEqual([{ type: 'text-start', id: 't1' }])
})

test('rejects a body that is not a UI message chunk', async () => {
  const stream = resumeChunks({ body: bodyOf(['data: {"type":"nope"}\n\n']), onResume: () => {} })
  const readAll = async (): Promise<void> => {
    for await (const chunk of stream) void chunk
  }
  await expect(readAll()).rejects.toThrow()
})
