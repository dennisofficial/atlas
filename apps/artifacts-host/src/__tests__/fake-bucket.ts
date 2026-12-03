import type {
  ArtifactBucket,
  BucketListOptions,
  BucketListPage,
  BucketObject,
  StoredObject,
} from '../route-object'

export type FakeBucket = ArtifactBucket & {
  readonly gets: string[]
  readonly puts: string[]
  readonly deletes: string[]
  write(args: { key: string; text: string }): void
  writeBytes(args: { key: string; bytes: Uint8Array }): void
  remove(key: string): void
}

export type FakeBucketSettings = { pageSize?: number }

type StoredEntry = { bytes: Uint8Array; uploaded: Date }

export const UPLOADED_AT = new Date('2026-12-03T09:00:00.000Z')

const encoder = new TextEncoder()

const streamOf = (bytes: Uint8Array): ReadableStream<Uint8Array> => {
  const copy = new Uint8Array(bytes)
  return new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(copy)
      controller.close()
    },
  })
}

const etagOf = (bytes: Uint8Array): string => {
  const hash = [...bytes].reduce((accumulated, byte) => (accumulated * 31 + byte) % 0xfffffffb, 0)
  return `"${hash.toString(16)}"`
}

const entryOf = (text: string): StoredEntry => ({
  bytes: encoder.encode(text),
  uploaded: UPLOADED_AT,
})

export const storedObjectOf = (text: string): StoredObject => {
  const bytes = encoder.encode(text)
  return { body: streamOf(bytes), etag: etagOf(bytes) }
}

const bucketObjectOf = (entry: StoredEntry): BucketObject => ({
  body: streamOf(entry.bytes),
  httpEtag: etagOf(entry.bytes),
  size: entry.bytes.byteLength,
  uploaded: entry.uploaded,
  text: async () => new TextDecoder().decode(entry.bytes),
  arrayBuffer: async () => entry.bytes.slice().buffer,
})

const listPageOf = ({
  stored,
  options,
}: {
  stored: Map<string, StoredEntry>
  options: BucketListOptions
}): BucketListPage => {
  const prefix = options.prefix ?? ''
  const matching = [...stored.keys()].filter((key) => key.startsWith(prefix)).sort()
  const start = options.cursor === undefined ? 0 : Number(options.cursor)
  const limit = options.limit ?? matching.length
  const window = matching.slice(start, start + limit)
  const truncated = start + window.length < matching.length
  return {
    objects: window.flatMap((key) => {
      const entry = stored.get(key)
      return entry === undefined
        ? []
        : [{ key, size: entry.bytes.byteLength, uploaded: entry.uploaded }]
    }),
    truncated,
    ...(truncated ? { cursor: String(start + window.length) } : {}),
  }
}

export const fakeBucketOf = (
  files: Record<string, string> = {},
  settings: FakeBucketSettings = {},
): FakeBucket => {
  const stored = new Map(Object.entries(files).map(([key, text]) => [key, entryOf(text)]))
  const gets: string[] = []
  const puts: string[] = []
  const deletes: string[] = []
  return {
    gets,
    puts,
    deletes,
    write: ({ key, text }) => {
      stored.set(key, entryOf(text))
    },
    writeBytes: ({ key, bytes }) => {
      stored.set(key, { bytes: new Uint8Array(bytes), uploaded: UPLOADED_AT })
    },
    remove: (key) => {
      stored.delete(key)
    },
    get: async (key) => {
      gets.push(key)
      const entry = stored.get(key)
      return entry === undefined ? null : bucketObjectOf(entry)
    },
    put: async (key, body) => {
      puts.push(key)
      stored.set(key, { bytes: new Uint8Array(body), uploaded: UPLOADED_AT })
      return { uploaded: UPLOADED_AT }
    },
    delete: async (key) => {
      deletes.push(key)
      stored.delete(key)
    },
    list: async (listOptions) =>
      listPageOf({
        stored,
        options: {
          ...listOptions,
          ...(settings.pageSize === undefined ? {} : { limit: settings.pageSize }),
        },
      }),
  }
}
