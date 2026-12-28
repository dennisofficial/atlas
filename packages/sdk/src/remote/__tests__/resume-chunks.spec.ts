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

const TOKEN = 'a2.0.0.abcdef12.50b930deaa090fcc'
const START = `id: ${TOKEN}\ndata: {"type":"text-start","id":"t1"}\n\n`
const DELTA = `id: ${TOKEN}\ndata: {"type":"text-delta","id":"t1","delta":"hi"}\n\n`
const DONE = 'data: [DONE]\n\n'

test('parses frames split across byte chunks and keeps the last id', async () => {
  for (const size of [1, 2, 7, 64]) {
    const result = await read(splitEvery(`${START}${DELTA}${DONE}`, size))
    expect(result.chunks).toEqual([
      { type: 'text-start', id: 't1' },
      { type: 'text-delta', id: 't1', delta: 'hi' },
    ])
    expect(result.resumes).toEqual([TOKEN, TOKEN])
  }
})

test('skips comments and leaves the resume point unchanged without an id', async () => {
  const result = await read([
    ': keep-alive\n\n',
    'id: a2.3.0.abcdef12.50b930deaa090fcc\n',
    'data: {"type":"text-start","id":"t1"}\n\n',
    'data: {"type":"text-end","id":"t1"}\n\n',
    DONE,
  ])
  expect(result.resumes).toEqual(['a2.3.0.abcdef12.50b930deaa090fcc'])
  expect(result.chunks.map((chunk) => chunk.type)).toEqual(['text-start', 'text-end'])
})

test('ignores a malformed id and a frame with no data', async () => {
  const result = await read([
    'id: nope\ndata: {"type":"text-start","id":"t1"}\n\n',
    'id: a2.4.0.abcdef12.50b930deaa090fcc\n\n',
    DONE,
  ])
  expect(result.resumes).toEqual(['a2.4.0.abcdef12.50b930deaa090fcc'])
  expect(result.chunks).toEqual([{ type: 'text-start', id: 't1' }])
})

test('ignores a token of an older shape', async () => {
  const result = await read([
    'id: a1.4.0.abcdef12\ndata: {"type":"text-start","id":"t1"}\n\n',
    DONE,
  ])
  expect(result.resumes).toEqual([])
  expect(result.chunks).toEqual([{ type: 'text-start', id: 't1' }])
})

test('handles CRLF frames and a final frame without a blank line', async () => {
  const result = await read([
    'id: a2.2.0.abcdef12.50b930deaa090fcc\r\ndata: {"type":"text-start","id":"t1"}\r\n\r\n',
    'id: a2.2.0.abcdef12.50b930deaa090fcc\r\ndata: {"type":"text-end","id":"t1"}',
  ])
  expect(result.resumes).toEqual([
    'a2.2.0.abcdef12.50b930deaa090fcc',
    'a2.2.0.abcdef12.50b930deaa090fcc',
  ])
  expect(result.chunks.map((chunk) => chunk.type)).toEqual(['text-start', 'text-end'])
})

test('stops at DONE and drops what follows', async () => {
  const result = await read([
    `${START}${DONE}id: a2.9.0.abcdef12.50b930deaa090fcc\ndata: {"type":"text-end","id":"t1"}\n\n`,
  ])
  expect(result.chunks).toEqual([{ type: 'text-start', id: 't1' }])
})

test('reads a tool call whose hidden input JSON left out', async () => {
  const result = await read([
    'data: {"type":"tool-input-available","toolCallId":"c1","toolName":"bash","dynamic":true}\n\n',
    DONE,
  ])
  expect(result.chunks).toEqual([
    {
      type: 'tool-input-available',
      toolCallId: 'c1',
      toolName: 'bash',
      dynamic: true,
      input: undefined,
    },
  ])
})

test('rejects a body that is not a UI message chunk', async () => {
  const stream = resumeChunks({ body: bodyOf(['data: {"type":"nope"}\n\n']), onResume: () => {} })
  const readAll = async (): Promise<void> => {
    for await (const chunk of stream) void chunk
  }
  await expect(readAll()).rejects.toThrow()
})
