import { describe, expect, it } from 'bun:test'

import { listAll, type R2Api, retiredTags, retireOldReleases } from '../release-retention'

const BASE = 'https://api.cloudflare.com/client/v4/accounts/acct/r2/buckets/atlas-releases/objects'

type FakeBucket = { keys: string[]; deleted: string[]; pageSize: number }

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function listReply(args: { bucket: FakeBucket; url: URL }): Response {
  const prefix = args.url.searchParams.get('prefix') ?? ''
  const delimited = args.url.searchParams.get('delimiter') === '/'
  const start = Number(args.url.searchParams.get('cursor') ?? '0')
  const matching = args.bucket.keys.filter((key) => key.startsWith(prefix))
  const entries = delimited
    ? [...new Set(matching.map((key) => `${prefix}${key.slice(prefix.length).split('/')[0]}/`))]
    : matching
  const page = entries.slice(start, start + args.bucket.pageSize)
  const truncated = start + args.bucket.pageSize < entries.length
  return json({
    success: true,
    result: delimited ? [] : page.map((key) => ({ key })),
    result_info: {
      ...(delimited ? { delimited: page } : {}),
      ...(truncated ? { is_truncated: true, cursor: String(start + args.bucket.pageSize) } : {}),
    },
  })
}

function fakeApi(bucket: FakeBucket, index: { latest: string } | null = null): R2Api {
  return {
    token: 'token',
    accountId: 'acct',
    fetch: async (raw, init) => {
      const url = new URL(raw)
      const key = decodeURIComponent(url.pathname.slice(new URL(BASE).pathname.length + 1))
      if (init?.method === 'DELETE') {
        bucket.deleted.push(key)
        bucket.keys = bucket.keys.filter((existing) => existing !== key)
        return json({ success: true })
      }
      if (key === 'index.json') return index === null ? json({}, 404) : json(index)
      return listReply({ bucket, url })
    },
  }
}

const releaseKeys = (tag: string): string[] => [
  `releases/${tag}/atlas-linux-x64`,
  `releases/${tag}/Atlas 2.0-arm64-mac.zip`,
]

describe('retiredTags', () => {
  it('keeps the newest tui releases by version, not by name order', () => {
    const tags = ['tui-v2.9.0', 'tui-v2.10.0', 'tui-v1.423.19', 'tui-v2.10.1']
    expect(retiredTags({ tags, keep: 2, protect: [] })).toEqual(['tui-v2.9.0', 'tui-v1.423.19'])
  })

  it('never retires a tag outside the tui releases', () => {
    expect(
      retiredTags({ tags: ['web-ota', 'tui-v1.0.0', 'tui-v1.0.1'], keep: 1, protect: [] }),
    ).toEqual(['tui-v1.0.0'])
  })

  it('never retires a protected tag', () => {
    expect(
      retiredTags({
        tags: ['tui-v1.0.0', 'tui-v1.0.1', 'tui-v1.0.2'],
        keep: 1,
        protect: ['tui-v1.0.0'],
      }),
    ).toEqual(['tui-v1.0.1'])
  })
})

describe('listAll', () => {
  it('follows the cursor across pages', async () => {
    const bucket: FakeBucket = {
      keys: ['tui-v1.0.0', 'tui-v1.0.1', 'tui-v1.0.2'].flatMap(releaseKeys),
      deleted: [],
      pageSize: 2,
    }
    const listing = await listAll({ api: fakeApi(bucket), prefix: 'releases/', delimited: true })
    expect(listing.prefixes).toEqual([
      'releases/tui-v1.0.0/',
      'releases/tui-v1.0.1/',
      'releases/tui-v1.0.2/',
    ])
  })

  it('fails on an error reply rather than reading it as empty', async () => {
    const api: R2Api = {
      token: 'token',
      accountId: 'acct',
      fetch: async () => json({ success: false, errors: [{ code: 10000 }] }, 403),
    }
    await expect(listAll({ api, prefix: 'releases/', delimited: true })).rejects.toThrow('403')
  })

  it('repeats a rate-limited request instead of failing the release', async () => {
    const bucket: FakeBucket = { keys: releaseKeys('tui-v1.0.0'), deleted: [], pageSize: 10 }
    const inner = fakeApi(bucket)
    let calls = 0
    const api: R2Api = {
      ...inner,
      backoffMs: 0,
      fetch: async (url, init) => {
        calls++
        return calls < 3 ? new Response('null', { status: 429 }) : inner.fetch(url, init)
      },
    }
    const listing = await listAll({ api, prefix: 'releases/', delimited: true })
    expect(listing.prefixes).toEqual(['releases/tui-v1.0.0/'])
    expect(calls).toBe(3)
  })
})

describe('retireOldReleases', () => {
  it('deletes every object of the old releases and keeps the rest', async () => {
    const tags = ['tui-v1.0.0', 'tui-v1.0.1', 'tui-v1.0.2', 'tui-v1.0.3']
    const bucket: FakeBucket = {
      keys: ['index.json', 'releases/web-ota/web-update.json', ...tags.flatMap(releaseKeys)],
      deleted: [],
      pageSize: 3,
    }

    const retired = await retireOldReleases({ api: fakeApi(bucket), keep: 2, protect: [] })

    expect(retired).toEqual(['tui-v1.0.1', 'tui-v1.0.0'])
    expect(bucket.deleted.sort()).toEqual(
      [...releaseKeys('tui-v1.0.0'), ...releaseKeys('tui-v1.0.1')].sort(),
    )
    expect(bucket.keys).toContain('releases/web-ota/web-update.json')
    expect(bucket.keys).toContain('index.json')
  })

  it('keeps the release index.json names latest even when it is old', async () => {
    const tags = ['tui-v1.0.0', 'tui-v1.0.1', 'tui-v1.0.2']
    const bucket: FakeBucket = { keys: tags.flatMap(releaseKeys), deleted: [], pageSize: 10 }

    const retired = await retireOldReleases({
      api: fakeApi(bucket, { latest: 'tui-v1.0.0' }),
      keep: 1,
      protect: [],
    })

    expect(retired).toEqual(['tui-v1.0.1'])
  })
})
