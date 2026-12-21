import {
  parseSpec,
  routePathOf,
  subdomainOfLabel,
  type ArtifactSpec,
} from '@dltech/atlas-artifacts'

import type { HostSubdomain } from './host-label'

export type RouteObject = {
  artifactId: string
  subdomain: HostSubdomain
  name: string
  version: number
  serve: ArtifactSpec['serve']
  runtime: ArtifactSpec['runtime']
  worker: { main: string } | null
  ai: { env: readonly string[] } | null
}

export type RouteObjectFetcher = (subdomain: HostSubdomain) => Promise<RouteObject | null>

export type StoredObject = { body: ReadableStream<Uint8Array>; etag: string }

export type BucketObject = {
  body: ReadableStream<Uint8Array>
  httpEtag: string
  size: number
  uploaded: Date
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}

export type BucketListEntry = { key: string; size: number; uploaded: Date }

export type BucketListPage = {
  objects: readonly BucketListEntry[]
  truncated: boolean
  cursor?: string
}

export type BucketListOptions = { prefix?: string; cursor?: string; limit?: number }

export type ArtifactBucket = {
  get(key: string): Promise<BucketObject | null>
  put(
    key: string,
    body: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<{ uploaded: Date }>
  delete(key: string): Promise<void>
  list(options: BucketListOptions): Promise<BucketListPage>
}

export type ObjectFetcher = (key: string) => Promise<StoredObject | null>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFilled = (value: unknown): value is string => typeof value === 'string' && value.length > 0

const isRouteVersion = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1

const parseSpecOf = (raw: unknown): ArtifactSpec | null => {
  try {
    return parseSpec(raw)
  } catch {
    return null
  }
}

const envNamesOf = (raw: unknown): readonly string[] | null => {
  if (!isRecord(raw) || !Array.isArray(raw.env) || raw.env.length === 0) return null
  const names: string[] = []
  for (const entry of raw.env) {
    if (!isFilled(entry)) return null
    names.push(entry)
  }
  return names
}

export function parseRouteObject(raw: unknown): RouteObject | null {
  if (!isRecord(raw)) return null
  const { artifactId, subdomain, name, serve, version } = raw
  if (!isFilled(artifactId) || !isFilled(name)) return null
  if (!isRouteVersion(version)) return null
  const label = typeof subdomain === 'string' ? subdomainOfLabel(subdomain) : null
  if (label === null) return null
  const spec = parseSpecOf({ runtime: raw.runtime, worker: raw.worker, serve })
  if (spec === null) return null
  const env = raw.ai === undefined ? null : envNamesOf(raw.ai)
  if (raw.ai !== undefined && env === null) return null
  return {
    artifactId,
    subdomain: label,
    name,
    version,
    serve: spec.serve,
    runtime: spec.runtime,
    worker: spec.worker === undefined ? null : { main: spec.worker.main },
    ai: env === null ? null : { env },
  }
}

export const createRouteFetcher =
  (bucket: ArtifactBucket): RouteObjectFetcher =>
  async (subdomain) => {
    try {
      const object = await bucket.get(routePathOf({ id: subdomain }))
      if (object === null) return null
      const route = parseRouteObject(JSON.parse(await object.text()))
      return route === null || route.subdomain !== subdomain ? null : route
    } catch {
      return null
    }
  }

export const createObjectFetcher =
  (bucket: ArtifactBucket): ObjectFetcher =>
  async (key) => {
    try {
      const object = await bucket.get(key)
      return object === null ? null : { body: object.body, etag: object.httpEtag }
    } catch {
      return null
    }
  }

export async function listAllKeys({
  bucket,
  prefix,
}: {
  bucket: ArtifactBucket
  prefix: string
}): Promise<BucketListEntry[]> {
  const entries: BucketListEntry[] = []
  let cursor: string | undefined
  for (;;) {
    const page =
      cursor === undefined ? await bucket.list({ prefix }) : await bucket.list({ prefix, cursor })
    entries.push(...page.objects)
    const next = page.cursor
    if (!page.truncated || next === undefined || next === cursor) return entries
    cursor = next
  }
}
