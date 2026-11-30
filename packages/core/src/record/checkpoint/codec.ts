import { canonicalJson } from '../canonical'
import { sha256Hex } from '../../events/event-identity'
import { hostStateSchema } from './codec-schema'
import type { HostState } from './host-state'
import { MAX_CHECKPOINT_BYTES } from './plan'
import { spillHostState } from './spill'
import { fromWire, toWire } from './wire'

export type EncodedHostState =
  | { json: string; bytes: number; digest: string }
  | { oversize: true; bytes: number }

export type Sha256Hex = (bytes: Uint8Array) => string

const encoder = new TextEncoder()

export const digestOf = (json: string, sha256: Sha256Hex = sha256Hex): string =>
  sha256(encoder.encode(json))

export const encodeHostStateWith = (args: {
  state: HostState
  sha256: Sha256Hex
}): EncodedHostState => {
  const json = canonicalJson(toWire(spillHostState(args.state)))
  const bytes = encoder.encode(json).byteLength
  if (bytes > MAX_CHECKPOINT_BYTES) return { oversize: true, bytes }
  return { json, bytes, digest: digestOf(json, args.sha256) }
}

export const encodeHostState = (state: HostState): EncodedHostState =>
  encodeHostStateWith({ state, sha256: sha256Hex })

export const decodeHostState = (args: {
  json: string
  digest: string
  foldVersion: string
  expected: string
  sha256?: Sha256Hex | undefined
}): HostState | undefined => {
  if (args.foldVersion !== args.expected) return undefined
  if (digestOf(args.json, args.sha256) !== args.digest) return undefined
  try {
    const wire: unknown = JSON.parse(args.json)
    if (!hostStateSchema.safeParse(wire).success) return undefined
    return fromWire(wire) as HostState
  } catch {
    return undefined
  }
}
