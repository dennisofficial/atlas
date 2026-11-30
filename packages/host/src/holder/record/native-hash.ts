import { createHash } from 'node:crypto'
import { canonicalJson, type Hash, type RecordEvent } from '@dltech/atlas-core'

const encoder = new TextEncoder()

export const nativeSha256Hex = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

export const nativeChainHash = (event: RecordEvent): Hash =>
  nativeSha256Hex(encoder.encode(canonicalJson(event))) as Hash
