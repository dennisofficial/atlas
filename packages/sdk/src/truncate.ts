import { IDENTITY_KEYS } from './identity-keys'
import type { RemoteEvent } from './remote/types'

export const DEFAULT_MAX_STRING_BYTES = 64 * 1024

export const DEFAULT_MAX_EVENT_BYTES = 256 * 1024

const DEFAULT_MAX_ITEMS = 1000

const MAX_DEPTH = 32

const MIN_STRING_BYTES = 128

const MARKER_PATTERN = /\u2026 \[truncated: (\d+) bytes(?:, [^\]]*)?\]$/

const encoder = new TextEncoder()

const escapedBytesOf = (value: string): number => encoder.encode(JSON.stringify(value)).byteLength

const jsonBytesOf = (value: unknown): number => encoder.encode(JSON.stringify(value)).byteLength

const markerTextOf = (args: { originalBytes: number; detail?: string }): string =>
  `\u2026 [truncated: ${args.originalBytes} bytes${args.detail === undefined ? '' : args.detail}]`

const bytesInMarkerOf = (value: string): number | undefined => {
  const match = MARKER_PATTERN.exec(value)
  return match === null ? undefined : Number(match[1])
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const SCAN_DEPTH = 40

const lostBytesOf = (value: unknown, depth: number): number => {
  if (typeof value === 'string') return bytesInMarkerOf(value) ?? 0
  if (depth >= SCAN_DEPTH) return 0
  if (Array.isArray(value)) {
    const last = value.at(-1)
    const own = typeof last === 'string' ? bytesInMarkerOf(last) : undefined
    if (own !== undefined) return own
    return value.reduce((total, item) => total + lostBytesOf(item, depth + 1), 0)
  }
  if (!isPlainObject(value)) return 0
  const marker = value['$truncated']
  const own = typeof marker === 'string' ? bytesInMarkerOf(marker) : undefined
  if (own !== undefined) return own
  return Object.values(value).reduce<number>(
    (total, item) => total + lostBytesOf(item, depth + 1),
    0,
  )
}

/**
 * The original JSON size in bytes a value lost to this package, or `undefined` for a whole value.
 * A cut deeper than the value itself counts too, because the marker sits inside it.
 */
export const truncationOf = (value: unknown): number | undefined => {
  const lost = lostBytesOf(value, 0)
  return lost === 0 ? undefined : lost
}

/** Whether this package cut the value it replaces, by string, array, object or depth. */
export const isTruncated = (value: unknown): boolean => truncationOf(value) !== undefined

const prefixOf = (args: { value: string; suffix: string; limit: number }): string => {
  const codePoints = Array.from(args.value)
  let low = 0
  let high = codePoints.length
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    const candidate = codePoints.slice(0, middle).join('') + args.suffix
    if (escapedBytesOf(candidate) <= args.limit) low = middle
    else high = middle - 1
  }
  return codePoints.slice(0, low).join('')
}

const cutString = (value: string, limit: number): string => {
  const originalBytes = escapedBytesOf(value)
  if (originalBytes <= limit) return value
  const suffix = markerTextOf({ originalBytes })
  return prefixOf({ value, suffix, limit }) + suffix
}

type Limits = { maxStringBytes: number; maxItems: number }

const walk = (value: unknown, depth: number, limits: Limits): unknown => {
  if (typeof value === 'string') return cutString(value, limits.maxStringBytes)
  if (value === null || typeof value !== 'object') return value
  if (depth >= MAX_DEPTH)
    return markerTextOf({ originalBytes: jsonBytesOf(value), detail: `, depth ${String(depth)}` })
  if (Array.isArray(value)) {
    const total = value.length
    const kept = value.slice(0, limits.maxItems).map((item) => walk(item, depth + 1, limits))
    if (kept.length === total) return kept
    kept.push(
      markerTextOf({
        originalBytes: jsonBytesOf(value),
        detail: `, ${String(kept.length)}/${String(total)} items`,
      }),
    )
    return kept
  }
  if (!isPlainObject(value)) return value
  const entries = Object.entries(value)
  const out: Record<string, unknown> = {}
  for (const [key, item] of entries.slice(0, limits.maxItems))
    out[key] = walk(item, depth + 1, limits)
  if (entries.length > limits.maxItems)
    out['$truncated'] = markerTextOf({
      originalBytes: jsonBytesOf(value),
      detail: `, ${String(limits.maxItems)}/${String(entries.length)} keys`,
    })
  return out
}

export type EventTruncationOptions = {
  /** The most escaped JSON bytes one string may keep. Longer strings are cut and marked. */
  maxStringBytes?: number | undefined
  /** The most serialized bytes one event may take. Fields are cut further until it fits. */
  maxEventBytes?: number | undefined
}

const limitsOf = (options: EventTruncationOptions): Limits => ({
  maxStringBytes: options.maxStringBytes ?? DEFAULT_MAX_STRING_BYTES,
  maxItems: DEFAULT_MAX_ITEMS,
})

const KEPT_KEYS: ReadonlySet<string> = new Set(['toolName', 'name'])

const keptKey = (key: string): boolean => IDENTITY_KEYS.has(key) || KEPT_KEYS.has(key)

const CONTAINER_KEYS: ReadonlySet<string> = new Set(['event', 'chunk', 'key', 'outcome'])

const walkContainer = (value: unknown, depth: number, limits: Limits): unknown =>
  isPlainObject(value) ? walkEnvelope(value, depth, limits) : walk(value, depth, limits)

const walkParts = (value: unknown, depth: number, limits: Limits): unknown => {
  if (!Array.isArray(value)) return walk(value, depth, limits)
  if (depth >= MAX_DEPTH)
    return markerTextOf({ originalBytes: jsonBytesOf(value), detail: `, depth ${String(depth)}` })
  const kept = value.slice(0, limits.maxItems).map((item) => walkContainer(item, depth + 1, limits))
  if (kept.length === value.length) return kept
  kept.push(
    markerTextOf({
      originalBytes: jsonBytesOf(value),
      detail: `, ${String(kept.length)}/${String(value.length)} items`,
    }),
  )
  return kept
}

const walkEnvelope = (
  envelope: Record<string, unknown>,
  depth: number,
  limits: Limits,
): Record<string, unknown> => {
  if (depth >= MAX_DEPTH)
    return {
      $truncated: markerTextOf({
        originalBytes: jsonBytesOf(envelope),
        detail: `, depth ${String(depth)}`,
      }),
    }
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(envelope)) {
    if (keptKey(key)) out[key] = value
    else if (CONTAINER_KEYS.has(key)) out[key] = walkContainer(value, depth + 1, limits)
    else if (key === 'parts') out[key] = walkParts(value, depth + 1, limits)
    else out[key] = walk(value, depth + 1, limits)
  }
  return out
}

const walkEventOf = (event: RemoteEvent, limits: Limits): RemoteEvent =>
  walkEnvelope(event as unknown as Record<string, unknown>, 0, limits) as unknown as RemoteEvent

/** Cut one event to fit the receiver: long strings, long lists and deep values gain a marker. */
export const truncatedEventOf = <T extends RemoteEvent>(
  event: T,
  options: EventTruncationOptions,
): T => {
  const maxEventBytes = options.maxEventBytes ?? DEFAULT_MAX_EVENT_BYTES
  const limits = limitsOf(options)
  for (let pass = 0; pass < 16; pass += 1) {
    const cut = walkEventOf(event, limits) as T
    if (jsonBytesOf(cut) <= maxEventBytes) return cut
    if (limits.maxItems > 1) limits.maxItems = Math.floor(limits.maxItems / 2)
    else if (limits.maxStringBytes > MIN_STRING_BYTES)
      limits.maxStringBytes = Math.max(MIN_STRING_BYTES, Math.floor(limits.maxStringBytes / 2))
    else return cut
  }
  return walkEventOf(event, limits) as T
}
