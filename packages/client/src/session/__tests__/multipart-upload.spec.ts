import { describe, expect, it } from 'bun:test'

import type { SaidUpload } from '@dltech/atlas-core'

import { MultipartUpload, type MultipartReply } from '../multipart-upload'

const MIB = 1024 * 1024
const PART = 8 * MIB
const SIZE = PART + 1024

const upload: SaidUpload = {
  uploadId: 'upload-1',
  pathname: 'composer-uploads/user-1/upload-1/clip.mov',
  name: 'clip.mov',
  size: SIZE,
  mediaType: 'video/quicktime',
}

const reply: MultipartReply = {
  upload,
  uploadUrl: 'https://blob.example/composer-uploads/user-1/upload-1/clip.mov/mpu',
  validUntil: Date.now() + 60_000,
}

type Call = {
  action: string
  partNumber: number | undefined
  body: unknown
  headers: Record<string, string>
  signal: AbortSignal | undefined
}

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const handleOf = (call: Call): Response => {
  if (call.action === 'create') return answer(200, { key: 'folder/key', uploadId: 'mpu-upload-1' })
  if (call.action === 'upload') return answer(200, { etag: `etag-${call.partNumber}` })
  if (call.action === 'complete') return answer(200, { pathname: upload.pathname })
  return answer(400, { error: { code: 'unknown_action' } })
}

const transportOf = (handle: (call: Call) => Response | Promise<Response>) => {
  const calls: Call[] = []
  const fetchFn = (async (_url: string, init?: RequestInit) => {
    const headers: Record<string, string> = {}
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value
    })
    const part = headers['x-mpu-part-number']
    const call: Call = {
      action: headers['x-mpu-action'] ?? '',
      partNumber: part === undefined ? undefined : Number(part),
      body: init?.body,
      headers,
      signal: init?.signal ?? undefined,
    }
    calls.push(call)
    return handle(call)
  }) as unknown as typeof fetch
  return { calls, fetchFn }
}

const readerOf =
  (ranges: Array<{ start: number; end: number }>) =>
  async (args: { start: number; end: number }) => {
    ranges.push(args)
    return new Uint8Array(args.end - args.start).fill(7)
  }

const abortable = (signal: AbortSignal | undefined): Promise<Response> =>
  new Promise<Response>((_resolve, reject) => {
    signal?.addEventListener('abort', () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      reject(error)
    })
  })

describe('MultipartUpload', () => {
  it('uploads each part in order then completes, with progress from committed bytes', async () => {
    const ranges: Array<{ start: number; end: number }> = []
    const progress: number[] = []
    const transport = transportOf(handleOf)
    const multipart = new MultipartUpload({
      reply,
      read: readerOf(ranges),
      onProgress: (fraction) => progress.push(fraction),
      fetchFn: transport.fetchFn,
    })

    await multipart.start().done

    expect(transport.calls.map((call) => `${call.action}:${call.partNumber ?? ''}`)).toEqual([
      'create:',
      'upload:1',
      'upload:2',
      'complete:',
    ])
    expect(ranges).toEqual([
      { start: 0, end: PART },
      { start: PART, end: SIZE },
    ])
    expect(progress[0]).toBe(0)
    expect(progress[progress.length - 1]).toBe(1)
    const completeBody = transport.calls[3]?.body
    expect(typeof completeBody).toBe('string')
    expect(JSON.parse(completeBody as string)).toEqual([
      { etag: 'etag-1', partNumber: 1 },
      { etag: 'etag-2', partNumber: 2 },
    ])
    const partCall = transport.calls[1]
    expect(partCall?.headers['x-mpu-key']).toBe(encodeURIComponent('folder/key'))
    expect(partCall?.headers['x-mpu-upload-id']).toBe('mpu-upload-1')
    expect(partCall?.headers['x-vercel-blob-access']).toBe('private')
    expect(partCall?.headers['x-content-type']).toBe('video/quicktime')
  })

  it('sends a Blob part as a Blob without materializing its bytes', async () => {
    const transport = transportOf(handleOf)
    const multipart = new MultipartUpload({
      reply,
      read: async (args) => new Blob([new Uint8Array(args.end - args.start)]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    await multipart.start().done

    expect(transport.calls[1]?.body).toBeInstanceOf(Blob)
  })

  it('retries a 503, a 408 and a 429 before it succeeds', async () => {
    const refusals = [503, 408, 429]
    const transport = transportOf((call) => {
      if (call.action === 'upload' && call.partNumber === 1) {
        const refusal = refusals.shift()
        if (refusal !== undefined) return answer(refusal, { error: { code: 'busy' } })
      }
      return handleOf(call)
    })
    const multipart = new MultipartUpload({
      reply,
      read: readerOf([]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    await multipart.start().done

    expect(refusals).toEqual([])
    expect(transport.calls.filter((call) => call.action === 'upload')).toHaveLength(5)
  })

  it('retries a network failure up to the last attempt', async () => {
    const transport = transportOf(() => {
      throw new TypeError('network down')
    })
    const multipart = new MultipartUpload({
      reply,
      read: readerOf([]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    await expect(multipart.start().done).rejects.toThrow('multipart create failed at the network')
    expect(transport.calls).toHaveLength(4)
  })

  it('does not retry a permanent refusal', async () => {
    const transport = transportOf((call) =>
      call.action === 'upload' && call.partNumber === 2 ? answer(400, {}) : handleOf(call),
    )
    const multipart = new MultipartUpload({
      reply,
      read: readerOf([]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    await expect(multipart.start().done).rejects.toThrow('multipart upload answered 400')
    expect(transport.calls.map((call) => call.action)).toEqual(['create', 'upload', 'upload'])
  })

  it('resumes from the checkpoint on a later start without creating again', async () => {
    let partTwoBroken = true
    const transport = transportOf((call) => {
      if (call.action === 'upload' && call.partNumber === 2 && partTwoBroken) return answer(400, {})
      return handleOf(call)
    })
    const multipart = new MultipartUpload({
      reply,
      read: readerOf([]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    await expect(multipart.start().done).rejects.toThrow('answered 400')
    partTwoBroken = false
    await multipart.start().done

    expect(transport.calls.map((call) => `${call.action}:${call.partNumber ?? ''}`)).toEqual([
      'create:',
      'upload:1',
      'upload:2',
      'upload:2',
      'complete:',
    ])
  })

  it('aborts the active fetch and never retries after abort', async () => {
    const started = Promise.withResolvers<void>()
    const transport = transportOf((call) => {
      if (call.action !== 'upload') return handleOf(call)
      started.resolve()
      return abortable(call.signal)
    })
    const multipart = new MultipartUpload({
      reply,
      read: readerOf([]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    const handle = multipart.start()
    await started.promise
    await expect(multipart.start().done).rejects.toThrow('upload already running')
    handle.abort()

    await expect(handle.done).rejects.toThrow('upload aborted')
    expect(transport.calls.map((call) => call.action)).toEqual(['create', 'upload'])
  })

  it('refuses a truncated read so a short part never reaches Blob', async () => {
    const transport = transportOf(handleOf)
    const multipart = new MultipartUpload({
      reply,
      read: async (args) => new Uint8Array(args.end - args.start - 1),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    await expect(multipart.start().done).rejects.toThrow(
      'part 1 read 8388607 bytes, expected 8388608',
    )
    expect(transport.calls.map((call) => call.action)).toEqual(['create'])
  })

  it('refuses a completion that names another path', async () => {
    const transport = transportOf((call) =>
      call.action === 'complete' ? answer(200, { pathname: 'somewhere/else' }) : handleOf(call),
    )
    const multipart = new MultipartUpload({
      reply,
      read: readerOf([]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    await expect(multipart.start().done).rejects.toThrow('named a different path')
  })

  it('does nothing once the signed link has expired', async () => {
    const transport = transportOf(handleOf)
    const multipart = new MultipartUpload({
      reply: { ...reply, validUntil: 0 },
      read: readerOf([]),
      onProgress: () => {},
      fetchFn: transport.fetchFn,
    })

    expect(multipart.expired).toBe(true)
    await expect(multipart.start().done).rejects.toThrow('upload link expired')
    expect(transport.calls).toEqual([])
  })
})
