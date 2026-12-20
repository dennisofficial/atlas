import type { RemoteAuth, RemoteBatch, RemoteEvent } from './types'

export const MAX_BATCH_BYTES = 512 * 1024

export type HandlerAuth = {
  /** Check every request yourself, for example against a session or a signature. */
  authorize?: ((request: Request) => boolean | Promise<boolean>) | undefined
  /** Accept only `Authorization: Bearer <token>`. */
  token?: string | undefined
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const equalConstantTime = (left: string, right: string): boolean => {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  let difference = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) difference |= (a[index] ?? 0) ^ (b[index] ?? 0)
  return difference === 0
}

export const authorized = async (options: HandlerAuth, request: Request): Promise<boolean> => {
  if (options.authorize !== undefined) return options.authorize(request)
  if (options.token === undefined) return true
  return equalConstantTime(request.headers.get('authorization') ?? '', `Bearer ${options.token}`)
}

export const bodyOf = async (request: Request): Promise<unknown> => {
  const length = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(length) && length > MAX_BATCH_BYTES) return undefined
  const text = await request.text()
  if (text.length > MAX_BATCH_BYTES) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export const batchOf = (value: unknown): RemoteBatch | undefined => {
  if (!isRecord(value)) return undefined
  const { streamId, seq, events, dropped, epoch } = value
  if (typeof streamId !== 'string' || streamId === '') return undefined
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) return undefined
  if (!Array.isArray(events)) return undefined
  return {
    streamId,
    seq,
    events: events as RemoteEvent[],
    ...(typeof epoch === 'string' ? { epoch } : {}),
    ...(typeof dropped === 'number' ? { dropped } : {}),
  }
}

export const headersOf = async (
  auth: RemoteAuth,
  base: Record<string, string>,
): Promise<Record<string, string>> => {
  const extra = auth.headers === undefined ? {} : await auth.headers()
  return {
    ...base,
    ...(auth.token === undefined ? {} : { authorization: `Bearer ${auth.token}` }),
    ...extra,
  }
}
