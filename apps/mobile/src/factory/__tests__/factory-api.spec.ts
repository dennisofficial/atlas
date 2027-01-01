import { createApiClient } from '@dltech/atlas-api-router'
import { unwrappedBodyOf } from '@dltech/atlas-api-router/testing'
import { EJobKind } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { factoryApi } from '../factory-api'

const setup = (responses: Record<string, unknown>) => {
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
      return Response.json({ result: { data: responses[route] ?? null } })
    },
    { preconnect: () => undefined },
  )
  return {
    requests,
    client: factoryApi({ api: createApiClient({ baseUrl: 'https://test.example', fetchFn }) }),
  }
}

describe('the factory requests of the app', () => {
  it('leaves out the visit until there is one', async () => {
    const { client, requests } = setup({ 'factory.list': { projects: [], decisions: [] } })
    await client.list({ since: null })
    await client.list({ since: '2026-12-31T08:00:00.000Z' })
    expect(requests).toEqual([
      { route: 'factory.list', input: {} },
      { route: 'factory.list', input: { since: '2026-12-31T08:00:00.000Z' } },
    ])
  })

  it('reads one project and turns its factory off', async () => {
    const { client, requests } = setup({})
    await client.read({ projectId: 'p1', since: null })
    await client.turnOff({ projectId: 'p1' })
    expect(requests).toEqual([
      { route: 'factory.read', input: { projectId: 'p1' } },
      { route: 'factory.turnOff', input: { projectId: 'p1' } },
    ])
  })

  it('turns a factory on with one call', async () => {
    const { client, requests } = setup({})
    const input = {
      projectId: 'p1',
      timezone: 'UTC',
      jobs: [{ kind: EJobKind.Dependencies, enabled: false }],
    }
    await client.turnOn(input)
    expect(requests).toEqual([{ route: 'factory.turnOn', input }])
  })

  it('asks what a job will be told', async () => {
    const { client, requests } = setup({ 'routines.runPrompt': { prompt: 'Do it.' } })
    expect(await client.runPrompt({ routineId: 'rt_1' })).toBe('Do it.')
    expect(requests).toEqual([{ route: 'routines.runPrompt', input: { routineId: 'rt_1' } }])
  })

  it('changes a job through its routine', async () => {
    const { client, requests } = setup({})
    await client.updateJob({ routineId: 'rt_1', enabled: false })
    await client.removeJob({ routineId: 'rt_1' })
    expect(requests).toEqual([
      { route: 'routines.update', input: { routineId: 'rt_1', enabled: false } },
      { route: 'routines.remove', input: { routineId: 'rt_1' } },
    ])
  })
})
