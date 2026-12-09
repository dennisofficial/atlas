import { createApiClient } from '@dltech/atlas-api-router'
import { unwrappedBodyOf } from '@dltech/atlas-api-router/testing'
import { describe, expect, it } from 'bun:test'

import { artifactsApi } from '../artifacts-api'

const summary = {
  subdomain: 'quiet-otter',
  name: 'quiet-otter',
  url: 'https://quiet-otter.byatlas.site',
  status: 'ready' as const,
  updatedAt: '2026-12-03T10:00:00.000Z',
}

const entry = { key: 'notes/today', size: 12, updatedAt: '2026-12-03T10:00:00.000Z' }

const setup = () => {
  const requests: { route: string; input: unknown }[] = []
  const fetchFn: typeof fetch = Object.assign(
    async (target: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(target))
      const route = url.pathname.split('/').at(-1) ?? ''
      const body = init?.body ? JSON.parse(String(init.body)) : null
      const input = url.searchParams.has('input')
        ? JSON.parse(url.searchParams.get('input') ?? '{}')
        : unwrappedBodyOf(body)
      requests.push({ route, input })
      if (route === 'artifacts.list')
        return Response.json({ result: { data: { artifacts: [summary] } } })
      if (route === 'artifacts.get')
        return Response.json({
          result: {
            data: {
              artifact: summary,
              build: {
                status: 'ready',
                log: null,
                failure: null,
                durationMs: 1200,
                updatedAt: entry.updatedAt,
              },
            },
          },
        })
      if (route === 'artifacts.dataList')
        return Response.json({ result: { data: { entries: [entry] } } })
      if (route === 'artifacts.dataGet')
        return Response.json({
          result: {
            data: { entry: input.key === 'missing' ? null : { ...entry, value: { hits: 3 } } },
          },
        })
      if (route === 'artifacts.dataSet') return Response.json({ result: { data: { entry } } })
      if (route === 'artifacts.dataDelete')
        return Response.json({ result: { data: { deleted: true } } })
      return Response.json({ result: { data: { ok: true } } })
    },
    { preconnect: () => undefined },
  )
  return {
    requests,
    api: artifactsApi({ api: createApiClient({ baseUrl: 'https://test.example', fetchFn }) }),
  }
}

describe('mobile artifacts API', () => {
  it('lists artifacts', async () => {
    const { api, requests } = setup()
    expect(await api.list()).toEqual([summary])
    expect(requests.map((request) => request.route)).toEqual(['artifacts.list'])
  })

  it('loads one artifact with its build', async () => {
    const { api, requests } = setup()
    const result = await api.get({ subdomain: 'quiet-otter' })
    expect(result.artifact).toEqual(summary)
    expect(result.build.durationMs).toBe(1200)
    expect(requests.at(-1)).toEqual({
      route: 'artifacts.get',
      input: { subdomain: 'quiet-otter' },
    })
  })

  it('unpublishes the artifact by subdomain', async () => {
    const { api, requests } = setup()
    await api.remove({ subdomain: 'quiet-otter' })
    expect(requests.at(-1)).toEqual({
      route: 'artifacts.unpublish',
      input: { subdomain: 'quiet-otter' },
    })
  })

  it('lists, reads, writes and deletes data keys', async () => {
    const { api, requests } = setup()
    expect(await api.dataList({ subdomain: 'quiet-otter' })).toEqual([entry])
    expect(await api.dataGet({ subdomain: 'quiet-otter', key: 'notes/today' })).toEqual({
      entry,
      value: { hits: 3 },
    })
    expect(await api.dataGet({ subdomain: 'quiet-otter', key: 'missing' })).toBeNull()
    expect(
      await api.dataSet({ subdomain: 'quiet-otter', key: 'notes/today', value: { hits: 4 } }),
    ).toEqual(entry)
    await api.dataDelete({ subdomain: 'quiet-otter', key: 'notes/today' })
    expect(requests.map((request) => request.input)).toEqual([
      { subdomain: 'quiet-otter' },
      { subdomain: 'quiet-otter', key: 'notes/today' },
      { subdomain: 'quiet-otter', key: 'missing' },
      { subdomain: 'quiet-otter', key: 'notes/today', value: { hits: 4 } },
      { subdomain: 'quiet-otter', key: 'notes/today' },
    ])
  })
})
