import {
  MAX_DATA_KEY_CHARS,
  MAX_DATA_VALUE_BYTES,
  dataKeyOfPath,
  dataPathOf,
  dataPrefixOf,
} from '@dltech/atlas-artifacts'

import type { ArtifactBucket } from './route-object'
import { listAllKeys } from './route-object'

export type ArtifactDataEntry = { key: string; size: number; updatedAt: string }

export type ArtifactDataRecord = ArtifactDataEntry & { value: unknown }

export class ArtifactDataKeyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArtifactDataKeyError'
  }
}

export class ArtifactDataValueError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArtifactDataValueError'
  }
}

export class ArtifactDataRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArtifactDataRequestError'
  }
}

export class ArtifactDataCorruptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArtifactDataCorruptError'
  }
}

const assertKey = (key: string): void => {
  if (key.length === 0) throw new ArtifactDataKeyError('key must not be empty')
  if (key.length > MAX_DATA_KEY_CHARS) {
    throw new ArtifactDataKeyError(`key exceeds ${MAX_DATA_KEY_CHARS} characters`)
  }
}

const encodedValueOf = (value: unknown): Uint8Array => {
  const body = JSON.stringify(value)
  if (body === undefined) throw new ArtifactDataRequestError('value must be JSON')
  const bytes = new TextEncoder().encode(body)
  if (bytes.byteLength > MAX_DATA_VALUE_BYTES) {
    throw new ArtifactDataValueError(`value exceeds ${MAX_DATA_VALUE_BYTES} bytes`)
  }
  return bytes
}

export async function listData({
  bucket,
  id,
  prefix,
}: {
  bucket: ArtifactBucket
  id: string
  prefix?: string
}): Promise<ArtifactDataEntry[]> {
  const stored = await listAllKeys({
    bucket,
    prefix: `${dataPrefixOf({ id })}${encodeURIComponent(prefix ?? '')}`,
  })
  return stored.flatMap((entry) => {
    const key = dataKeyOfPath({ id, path: entry.key })
    if (key === null) return []
    return [{ key, size: entry.size, updatedAt: entry.uploaded.toISOString() }]
  })
}

export async function readData({
  bucket,
  id,
  key,
}: {
  bucket: ArtifactBucket
  id: string
  key: string
}): Promise<ArtifactDataRecord | null> {
  assertKey(key)
  const object = await bucket.get(dataPathOf({ id, key }))
  if (object === null) return null
  const text = await object.text()
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new ArtifactDataCorruptError('the stored value is not JSON')
  }
  return { key, value, size: object.size, updatedAt: object.uploaded.toISOString() }
}

export async function writeData({
  bucket,
  id,
  key,
  value,
}: {
  bucket: ArtifactBucket
  id: string
  key: string
  value: unknown
}): Promise<ArtifactDataEntry> {
  assertKey(key)
  const bytes = encodedValueOf(value)
  const written = await bucket.put(dataPathOf({ id, key }), bytes, {
    httpMetadata: { contentType: 'application/json' },
  })
  return { key, size: bytes.byteLength, updatedAt: written.uploaded.toISOString() }
}

export async function removeData({
  bucket,
  id,
  key,
}: {
  bucket: ArtifactBucket
  id: string
  key: string
}): Promise<boolean> {
  assertKey(key)
  const path = dataPathOf({ id, key })
  const existing = await bucket.get(path)
  if (existing === null) return false
  await existing.body.cancel()
  await bucket.delete(path)
  return true
}
