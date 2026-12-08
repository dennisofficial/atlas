import { compareSemver, versionFromTag } from '../packages/core/src/version/semver'

const BUCKET = 'atlas-releases'
const RELEASES_PREFIX = 'releases/'
const INDEX_KEY = 'index.json'
const RETIRED_TAG_PREFIX = 'tui-v'
const PAGE_SIZE = 1000
const DELETE_CONCURRENCY = 4
const REQUEST_ATTEMPTS = 8
const REQUEST_BACKOFF_MS = 2000
const REQUEST_BACKOFF_CAP_MS = 60_000

export const RETAINED_RELEASES = 10

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export type R2Api = { token: string; accountId: string; fetch: Fetch; backoffMs?: number }

type ListReply = {
  success: boolean
  errors?: unknown
  result?: Array<{ key: string }>
  result_info?: { cursor?: string; is_truncated?: boolean; delimited?: string[] }
}

type Listing = { keys: string[]; prefixes: string[] }

export function retiredTags(args: {
  tags: readonly string[]
  keep: number
  protect: readonly string[]
}): string[] {
  return args.tags
    .flatMap((tag) => {
      const version = versionFromTag({ tag, prefix: RETIRED_TAG_PREFIX })
      return version === null ? [] : [{ tag, version }]
    })
    .sort((left, right) => compareSemver(right.version, left.version))
    .slice(args.keep)
    .map(({ tag }) => tag)
    .filter((tag) => !args.protect.includes(tag))
}

const objectsUrlOf = (api: R2Api): string =>
  `https://api.cloudflare.com/client/v4/accounts/${api.accountId}/r2/buckets/${BUCKET}/objects`

const authOf = (api: R2Api): RequestInit['headers'] => ({ authorization: `Bearer ${api.token}` })

const retryAfterMs = (response: Response): number | undefined => {
  const seconds = Number(response.headers.get('retry-after'))
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined
}

async function request(args: { api: R2Api; url: string; init: RequestInit }): Promise<Response> {
  const backoffMs = args.api.backoffMs ?? REQUEST_BACKOFF_MS
  for (let attempt = 1; ; attempt++) {
    const response = await args.api.fetch(args.url, args.init)
    const retryable = response.status === 429 || response.status >= 500
    if (!retryable || attempt >= REQUEST_ATTEMPTS) return response
    const wait = retryAfterMs(response) ?? backoffMs * 2 ** (attempt - 1)
    await Bun.sleep(Math.min(wait, REQUEST_BACKOFF_CAP_MS))
  }
}

async function listPage(args: {
  api: R2Api
  prefix: string
  delimited: boolean
  cursor: string | undefined
}): Promise<ListReply> {
  const query = new URLSearchParams({ prefix: args.prefix, per_page: String(PAGE_SIZE) })
  if (args.delimited) query.set('delimiter', '/')
  if (args.cursor !== undefined) query.set('cursor', args.cursor)
  const url = `${objectsUrlOf(args.api)}?${query}`
  const response = await request({ api: args.api, url, init: { headers: authOf(args.api) } })
  const reply = (await response.json().catch(() => null)) as ListReply | null
  if (!response.ok || reply === null || !reply.success) {
    throw new Error(
      `listing ${args.prefix} answered ${response.status} ${JSON.stringify(reply?.errors)}`,
    )
  }
  return reply
}

export async function listAll(args: {
  api: R2Api
  prefix: string
  delimited: boolean
}): Promise<Listing> {
  const listing: Listing = { keys: [], prefixes: [] }
  let cursor: string | undefined
  do {
    const reply = await listPage({ ...args, cursor })
    listing.keys.push(...(reply.result ?? []).map((object) => object.key))
    listing.prefixes.push(...(reply.result_info?.delimited ?? []))
    cursor = reply.result_info?.is_truncated === true ? reply.result_info.cursor : undefined
  } while (cursor !== undefined)
  return listing
}

const objectUrlOf = (args: { api: R2Api; key: string }): string =>
  `${objectsUrlOf(args.api)}/${args.key.split('/').map(encodeURIComponent).join('/')}`

async function deleteObject(args: { api: R2Api; key: string }): Promise<void> {
  const response = await request({
    api: args.api,
    url: objectUrlOf(args),
    init: { method: 'DELETE', headers: authOf(args.api) },
  })
  if (!response.ok) throw new Error(`deleting ${args.key} answered ${response.status}`)
}

async function latestTagOf(api: R2Api): Promise<string | undefined> {
  const response = await request({
    api,
    url: objectUrlOf({ api, key: INDEX_KEY }),
    init: { headers: authOf(api) },
  })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`reading ${INDEX_KEY} answered ${response.status}`)
  const index = (await response.json()) as { latest?: unknown }
  return typeof index.latest === 'string' ? index.latest : undefined
}

async function deleteAll(args: { api: R2Api; keys: readonly string[] }): Promise<void> {
  const queue = [...args.keys]
  const drain = async (): Promise<void> => {
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      await deleteObject({ api: args.api, key })
    }
  }
  await Promise.all(Array.from({ length: DELETE_CONCURRENCY }, drain))
}

export async function retireOldReleases(args: {
  api: R2Api
  keep: number
  protect: readonly string[]
}): Promise<string[]> {
  const latest = await latestTagOf(args.api)
  const { prefixes } = await listAll({ api: args.api, prefix: RELEASES_PREFIX, delimited: true })
  const tags = prefixes.map((prefix) => prefix.slice(RELEASES_PREFIX.length).replace(/\/$/, ''))
  const protect = latest === undefined ? args.protect : [...args.protect, latest]
  const retired = retiredTags({ tags, keep: args.keep, protect })
  for (const tag of retired) {
    const prefix = `${RELEASES_PREFIX}${tag}/`
    const { keys } = await listAll({ api: args.api, prefix, delimited: false })
    await deleteAll({ api: args.api, keys })
    console.log(`retired ${prefix} (${keys.length} objects)`)
  }
  return retired
}

export function r2ApiFromEnv(): R2Api {
  const token = process.env.CLOUDFLARE_API_TOKEN
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
  if (token === undefined || token === '') throw new Error('CLOUDFLARE_API_TOKEN is not set')
  if (accountId === undefined || accountId === '')
    throw new Error('CLOUDFLARE_ACCOUNT_ID is not set')
  return { token, accountId, fetch: (url, init) => fetch(url, init) }
}

if (import.meta.main) {
  const retired = await retireOldReleases({
    api: r2ApiFromEnv(),
    keep: RETAINED_RELEASES,
    protect: [],
  })
  console.log(`retired ${retired.length} releases, kept the newest ${RETAINED_RELEASES}`)
}
