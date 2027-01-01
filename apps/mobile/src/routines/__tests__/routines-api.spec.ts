import { createApiClient } from '@dltech/atlas-api-router'
import { unwrappedBodyOf } from '@dltech/atlas-api-router/testing'
import { EPublisher } from '@dltech/atlas-core'
import type { Routine, RoutineRunRow } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { routinesApi } from '../routines-api'

const routine: Routine = {
  routineId: 'rt_1',
  projectId: 'p1',
  name: 'Morning triage',
  prompt: 'Triage the inbox.',
  cron: '0 7 * * *',
  timezone: 'Europe/London',
  once: false,
  publisher: EPublisher.Operator,
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: '2026-12-07T07:00:00.000Z',
  lastRunAt: null,
  lastSessionId: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}

const run: RoutineRunRow = {
  runId: 'run_1',
  scheduledFor: '2026-12-06T07:00:00.000Z',
  outcome: 'started',
  reason: null,
  sessionId: 'ses_0',
  at: '2026-12-06T07:00:02.000Z',
}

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
      if (route === 'routines.list')
        return Response.json({ result: { data: { routines: [routine] } } })
      if (route === 'routines.get') return Response.json({ result: { data: routine } })
      if (route === 'routines.runs') return Response.json({ result: { data: { runs: [run] } } })
      if (route === 'routines.update')
        return Response.json({ result: { data: { ...routine, enabled: input.enabled } } })
      if (route === 'routines.runNow')
        return Response.json({ result: { data: { sessionId: 'ses_1' } } })
      if (route === 'routines.remove') return Response.json({ result: { data: { removed: true } } })
      if (route === 'routines.removeKpi')
        return Response.json({ result: { data: { removed: true } } })
      return Response.json({ result: { data: { ok: true } } })
    },
    { preconnect: () => undefined },
  )
  return {
    requests,
    api: routinesApi({ api: createApiClient({ baseUrl: 'https://test.example', fetchFn }) }),
  }
}

describe('mobile routines API', () => {
  it('lists routines', async () => {
    const { api, requests } = setup()
    expect(await api.list()).toEqual([routine])
    expect(requests).toEqual([{ route: 'routines.list', input: {} }])
  })

  it('reads one routine', async () => {
    const { api, requests } = setup()
    expect(await api.get({ routineId: 'rt_1' })).toEqual(routine)
    expect(requests).toEqual([{ route: 'routines.get', input: { routineId: 'rt_1' } }])
  })

  it('reads the recent runs of a routine', async () => {
    const { api, requests } = setup()
    expect(await api.runs({ routineId: 'rt_1', limit: 6 })).toEqual([run])
    expect(requests).toEqual([{ route: 'routines.runs', input: { routineId: 'rt_1', limit: 6 } }])
  })

  it('pauses a routine by turning it off', async () => {
    const { api, requests } = setup()
    const paused = await api.setEnabled({ routineId: 'rt_1', enabled: false })
    expect(paused.enabled).toBe(false)
    expect(requests.at(-1)).toEqual({
      route: 'routines.update',
      input: { routineId: 'rt_1', enabled: false },
    })
  })

  it('runs a routine now and returns its session', async () => {
    const { api, requests } = setup()
    expect(await api.runNow({ routineId: 'rt_1' })).toEqual({ sessionId: 'ses_1' })
    expect(requests.at(-1)).toEqual({ route: 'routines.runNow', input: { routineId: 'rt_1' } })
  })

  it('removes one KPI of a routine', async () => {
    const { api, requests } = setup()
    expect(await api.removeKpi({ routineId: 'rt_1', key: 'findings' })).toEqual({ removed: true })
    expect(requests.at(-1)).toEqual({
      route: 'routines.removeKpi',
      input: { routineId: 'rt_1', key: 'findings' },
    })
  })

  it('deletes a routine', async () => {
    const { api, requests } = setup()
    expect(await api.remove({ routineId: 'rt_1' })).toEqual({ removed: true })
    expect(requests.at(-1)).toEqual({ route: 'routines.remove', input: { routineId: 'rt_1' } })
  })
})
