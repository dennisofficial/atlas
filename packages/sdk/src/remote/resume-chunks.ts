import { asSchema, uiMessageChunkSchema } from 'ai'
import type { UIMessageChunk } from 'ai'

import { parseResumeToken } from '../vercel/resume-token'
import { isRecord } from './http'

/** JSON drops the `input` of a call whose input is hidden or unknown, and the AI SDK's schema needs the key. */
const withInput = (value: unknown): unknown =>
  isRecord(value) && value.type === 'tool-input-available' && !('input' in value)
    ? { ...value, input: undefined }
    : value

const decodeChunk = async (data: string): Promise<UIMessageChunk> => {
  const value = withInput(JSON.parse(data))
  const result = await asSchema(uiMessageChunkSchema).validate?.(value)
  if (result === undefined) throw new Error('the UI message chunk schema has no validator')
  if (!result.success) throw result.error
  return result.value
}

const boundaryOf = (text: string): { end: number; next: number } | undefined => {
  const match = /\r?\n\r?\n/.exec(text)
  if (match === null) return undefined
  return { end: match.index, next: match.index + match[0].length }
}

const frameOf = (block: string): { id: string | undefined; data: string } => {
  let id: string | undefined
  const data: string[] = []
  for (const raw of block.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (line === '' || line.startsWith(':')) continue
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    const rest = colon === -1 ? '' : line.slice(colon + 1)
    const value = rest.startsWith(' ') ? rest.slice(1) : rest
    if (field === 'id' && parseResumeToken(value) !== undefined) id = value
    if (field === 'data') data.push(value)
  }
  return { id, data: data.join('\n') }
}

/**
 * Parse the SSE body of a resumable UI message stream. Each `id:` line reports the resume token of
 * the last frame, and a frame without one leaves it unchanged. `[DONE]` and comments are skipped.
 */
export const resumeChunks = (args: {
  body: ReadableStream<Uint8Array>
  onResume: (resumeFrom: string) => void
}): ReadableStream<UIMessageChunk> => {
  const reader = args.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let ended = false

  const close = async (
    controller: ReadableStreamDefaultController<UIMessageChunk>,
  ): Promise<void> => {
    await reader.cancel().catch(() => {})
    controller.close()
  }

  return new ReadableStream<UIMessageChunk>({
    async pull(controller) {
      for (;;) {
        const boundary = boundaryOf(buffer)
        if (boundary === undefined) {
          if (!ended) {
            const next = await reader.read()
            if (next.done === true) {
              ended = true
              buffer += decoder.decode()
              continue
            }
            buffer += decoder.decode(next.value, { stream: true })
            continue
          }
          if (buffer.trim() === '') {
            controller.close()
            return
          }
          buffer += '\n\n'
          continue
        }
        const block = buffer.slice(0, boundary.end)
        buffer = buffer.slice(boundary.next)
        const frame = frameOf(block)
        if (frame.id !== undefined) args.onResume(frame.id)
        if (frame.data === '[DONE]') {
          await close(controller)
          return
        }
        if (frame.data === '') continue
        controller.enqueue(await decodeChunk(frame.data))
        return
      }
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })
}
