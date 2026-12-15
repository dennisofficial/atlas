import { multipartPartSize, type SaidUpload } from '@dltech/atlas-core'

import type { UploadHandle } from './session-media'

export type MultipartReply = { upload: SaidUpload; uploadUrl: string; validUntil: number }

export type MultipartRead = (args: { start: number; end: number }) => Promise<Blob | Uint8Array>

export type MultipartUploadArgs = {
  reply: MultipartReply
  read: MultipartRead
  onProgress: (fraction: number) => void
  fetchFn?: typeof fetch
}

enum EMpuAction {
  Create = 'create',
  Upload = 'upload',
  Complete = 'complete',
}

const ATTEMPTS = 4
const RETRY_MS = 250
const BLOB_API_VERSION = '13'

const abortReason = (): Error => {
  const error = new Error('upload aborted')
  error.name = 'AbortError'
  return error
}

const bodyInitOf = (body: string | Blob | Uint8Array) => {
  if (!(body instanceof Uint8Array)) return body
  if (body.buffer instanceof ArrayBuffer)
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
  return new Uint8Array(body)
}

const isAbort = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isTransientStatus = (status: number): boolean =>
  status === 408 || status === 429 || status >= 500

const waitFor = async ({ ms, signal }: { ms: number; signal: AbortSignal }): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortReason())
      return
    }
    const stop = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      reject(abortReason())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })

export class MultipartUpload {
  readonly reply: MultipartReply
  private readonly read: MultipartRead
  private readonly onProgress: (fraction: number) => void
  private readonly fetchFn: typeof fetch
  private key: string | undefined
  private uploadId: string | undefined
  private readonly etags = new Map<number, string>()
  private committed = 0
  private running: Promise<void> | undefined

  constructor(args: MultipartUploadArgs) {
    this.reply = args.reply
    this.read = args.read
    this.onProgress = args.onProgress
    this.fetchFn = args.fetchFn ?? fetch
  }

  get expired(): boolean {
    return Date.now() > this.reply.validUntil
  }

  start(): UploadHandle {
    if (this.running !== undefined) {
      const done = Promise.reject(new Error('upload already running'))
      done.catch(() => {})
      return { done, abort: () => {} }
    }
    const controller = new AbortController()
    const done = this.run(controller.signal).finally(() => {
      if (this.running === done) this.running = undefined
    })
    this.running = done
    return { done, abort: () => controller.abort() }
  }

  private async run(signal: AbortSignal): Promise<void> {
    const { upload } = this.reply
    this.throwIfAborted(signal)
    if (this.expired) throw new Error('upload link expired')
    const partSize = multipartPartSize(upload.size)
    const count = Math.max(1, Math.ceil(upload.size / partSize))
    const total = Math.max(1, upload.size)
    this.onProgress(this.committed / total)
    await this.ensureCreated(signal)
    for (let partNumber = 1; partNumber <= count; partNumber += 1) {
      if (this.etags.has(partNumber)) continue
      this.throwIfAborted(signal)
      const start = (partNumber - 1) * partSize
      const end = Math.min(start + partSize, upload.size)
      const expected = end - start
      const chunk = await this.read({ start, end })
      this.throwIfAborted(signal)
      const length = chunk instanceof Uint8Array ? chunk.byteLength : chunk.size
      if (length !== expected) {
        throw new Error(`part ${partNumber} read ${length} bytes, expected ${expected}`)
      }
      const etag = await this.uploadPart({ partNumber, body: chunk, signal })
      this.etags.set(partNumber, etag)
      this.committed += expected
      this.onProgress(this.committed / total)
    }
    await this.complete(signal)
  }

  private async ensureCreated(signal: AbortSignal): Promise<void> {
    if (this.key !== undefined && this.uploadId !== undefined) return
    const reply = await this.send({ action: EMpuAction.Create, signal })
    const key = reply.key
    const uploadId = reply.uploadId
    if (typeof key !== 'string' || typeof uploadId !== 'string') {
      throw new Error('multipart create reply was missing its key')
    }
    this.key = key
    this.uploadId = uploadId
  }

  private async uploadPart(args: {
    partNumber: number
    body: Blob | Uint8Array
    signal: AbortSignal
  }): Promise<string> {
    const reply = await this.send({
      action: EMpuAction.Upload,
      body: args.body,
      partNumber: args.partNumber,
      signal: args.signal,
    })
    const etag = reply.etag
    if (typeof etag !== 'string') {
      throw new Error(`multipart part ${args.partNumber} reply was missing its etag`)
    }
    return etag
  }

  private async complete(signal: AbortSignal): Promise<void> {
    const parts = [...this.etags.entries()]
      .sort(([left], [right]) => left - right)
      .map(([partNumber, etag]) => ({ etag, partNumber }))
    const reply = await this.send({
      action: EMpuAction.Complete,
      body: JSON.stringify(parts),
      signal,
    })
    if (reply.pathname !== this.reply.upload.pathname) {
      throw new Error('multipart complete named a different path')
    }
  }

  private async send(args: {
    action: EMpuAction
    signal: AbortSignal
    partNumber?: number
    body?: string | Blob | Uint8Array
  }): Promise<Record<string, unknown>> {
    const headers = this.headersOf(args)
    for (let attempt = 0; ; attempt += 1) {
      this.throwIfAborted(args.signal)
      const outcome = await this.attempt({ ...args, headers })
      if ('reply' in outcome) return outcome.reply
      if (!outcome.retry || attempt + 1 >= ATTEMPTS) throw outcome.failure
      await waitFor({ ms: RETRY_MS * 2 ** attempt, signal: args.signal })
    }
  }

  private async attempt(args: {
    action: EMpuAction
    signal: AbortSignal
    headers: Record<string, string>
    body?: string | Blob | Uint8Array
  }): Promise<{ reply: Record<string, unknown> } | { failure: Error; retry: boolean }> {
    let response: Response
    try {
      response = await this.fetchFn(this.reply.uploadUrl, {
        method: 'POST',
        headers: args.headers,
        body: args.body === undefined ? null : bodyInitOf(args.body),
        signal: args.signal,
      })
    } catch (error) {
      if (args.signal.aborted || isAbort(error)) throw abortReason()
      return { failure: new Error(`multipart ${args.action} failed at the network`), retry: true }
    }
    const parsed: unknown = await response.json().catch(() => undefined)
    if (!response.ok) {
      return {
        failure: new Error(`multipart ${args.action} answered ${response.status}`),
        retry: isTransientStatus(response.status),
      }
    }
    if (!isRecord(parsed)) {
      return {
        failure: new Error(`multipart ${args.action} answered an unreadable body`),
        retry: true,
      }
    }
    return { reply: parsed }
  }

  private headersOf(args: {
    action: EMpuAction
    partNumber?: number
    body?: string | Blob | Uint8Array
  }): Record<string, string> {
    const headers: Record<string, string> = {
      'x-api-version': BLOB_API_VERSION,
      'x-vercel-blob-access': 'private',
      'x-content-type': this.reply.upload.mediaType,
      'x-mpu-action': args.action,
    }
    if (this.key !== undefined) headers['x-mpu-key'] = encodeURIComponent(this.key)
    if (this.uploadId !== undefined) headers['x-mpu-upload-id'] = this.uploadId
    if (args.partNumber !== undefined) headers['x-mpu-part-number'] = String(args.partNumber)
    if (typeof args.body === 'string') headers['content-type'] = 'application/json'
    return headers
  }

  private throwIfAborted(signal: AbortSignal): void {
    if (signal.aborted) throw abortReason()
  }
}
