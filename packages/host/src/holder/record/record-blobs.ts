import {
  blobRefsOf,
  blobValueOf,
  canonicalJson,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'

import type { RecordLoadMeter } from './record-load-meter'

const BLOB_FETCH_CONCURRENCY = 8

const valueBytes = (value: unknown): number =>
  new TextEncoder().encode(canonicalJson(value)).byteLength

export class RecordBlobs {
  private values = new Map<string, unknown>()
  private sizes = new Map<string, number>()

  valuesOf(): ReadonlyMap<string, unknown> {
    return this.values
  }

  has(hash: string): boolean {
    return this.values.has(hash)
  }

  size(): number {
    return this.values.size
  }

  retain(args: { hash: string; value: unknown; bytes: number }): void {
    this.values.set(args.hash, args.value)
    this.sizes.set(args.hash, args.bytes)
  }

  retainLocal(args: { hash: string; value: unknown }): void {
    this.retain({ hash: args.hash, value: args.value, bytes: valueBytes(args.value) })
  }

  retainedBytes(): number {
    let total = 0
    for (const bytes of this.sizes.values()) total += bytes
    return total
  }

  prune(events: readonly RecordEventBody[]): void {
    const referenced = new Set<string>()
    for (const event of events) {
      for (const ref of blobRefsOf(event)) referenced.add(ref.hash)
    }
    for (const hash of [...this.values.keys()]) {
      if (referenced.has(hash)) continue
      this.values.delete(hash)
      this.sizes.delete(hash)
    }
  }

  copy(): RecordBlobs {
    const copy = new RecordBlobs()
    copy.values = new Map(this.values)
    copy.sizes = new Map(this.sizes)
    return copy
  }
}

export const fetchMissingBlobs = async (args: {
  plane: ControlPlane
  blobs: RecordBlobs
  meter: RecordLoadMeter
  events: readonly RecordEvent[]
}): Promise<number> => {
  const missing = new Set<string>()
  for (const event of args.events) {
    for (const ref of blobRefsOf(event)) {
      if (!args.blobs.has(ref.hash)) missing.add(ref.hash)
    }
  }
  const hashes = [...missing]
  let fetchedBytes = 0
  await args.meter.blobs(async () => {
    for (let start = 0; start < hashes.length; start += BLOB_FETCH_CONCURRENCY) {
      const slice = hashes.slice(start, start + BLOB_FETCH_CONCURRENCY)
      const fetched = await Promise.all(slice.map((hash) => args.plane.readBlob({ hash })))
      for (const [index, blob] of fetched.entries()) {
        const hash = slice[index] as string
        if (blob === undefined) throw new Error(`the record store lost blob ${hash}`)
        args.blobs.retain({ hash, value: blobValueOf(blob.bytes), bytes: blob.bytes.byteLength })
        fetchedBytes += blob.bytes.byteLength
      }
    }
  })
  args.meter.blobsFetched({ count: hashes.length, bytes: fetchedBytes })
  return fetchedBytes
}
