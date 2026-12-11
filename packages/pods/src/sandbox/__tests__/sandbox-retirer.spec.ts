import { afterEach, describe, expect, it, spyOn, type Mock } from 'bun:test'

import { PLATFORM_CREDENTIAL_GAP } from '../../config/platform-credentials'
import type { PodsEnv } from '../../env'
import { SandboxNotConfiguredError } from '../../runtime/sandbox-not-configured-error'
import { fakeInstanceDb, instanceRowOf } from '../agent37/__tests__/agent37-instance-store.fixture'
import { podRetirerOf } from '../sandbox-retirer'

const KEYED_ENV: Pick<PodsEnv, 'agent37'> = {
  agent37: { apiKey: 'sk_live_1', template: 'tpl', resources: { cpu: 2, memory: 4, disk: 20 } },
}

type Call = { url: string; method: string; authorization: string | null; body: unknown }

let fetchSpy: Mock<typeof fetch> | undefined

const recordFetch = (calls: Call[]): void => {
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (
    url: string,
    init: RequestInit,
  ) => {
    calls.push({
      url: String(url),
      method: String(init.method),
      authorization: new Headers(init.headers).get('Authorization'),
      body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
    })
    return new Response(JSON.stringify({ id: 'i-old', status: 'running', url: '', metadata: {} }), {
      status: 200,
    })
  }) as unknown as typeof fetch)
}

describe('podRetirerOf', () => {
  afterEach(() => {
    fetchSpy?.mockRestore()
    fetchSpy = undefined
  })

  it('refuses to retire when the session has no Agent37 credential', async () => {
    const retirer = podRetirerOf({ env: { agent37: null }, db: fakeInstanceDb({ rows: [] }) })

    const retiring = retirer.retire({ podSessionId: 'p-1', instanceId: 'i-old' })

    await expect(retiring).rejects.toBeInstanceOf(SandboxNotConfiguredError)
    await expect(retiring).rejects.toThrow(PLATFORM_CREDENTIAL_GAP)
  })

  it('retires through the live Agent37 client with the env key and logs it', async () => {
    const calls: Call[] = []
    recordFetch(calls)
    const lines: string[] = []
    const retirer = podRetirerOf({
      env: KEYED_ENV,
      db: fakeInstanceDb({ rows: [] }),
      log: (line) => lines.push(line),
    })

    await retirer.retire({ podSessionId: 'p-1', instanceId: 'i-old' })

    expect(calls.map((call) => call.method)).toEqual(['PATCH', 'PATCH', 'GET'])
    expect(calls.every((call) => call.url.includes('i-old'))).toBe(true)
    expect(calls.every((call) => call.authorization === 'Bearer sk_live_1')).toBe(true)
    expect(calls[0]?.body).toEqual({ name: 'atlas-retired-p-1', metadata: null })
    expect(lines).toEqual(['agent37 retired instance i-old of p-1'])
  })

  it('unlinks the instance from the session row in the database', async () => {
    const row = instanceRowOf({ sandboxInstanceId: 'i-old', sandboxStatus: 'waking' })
    const retirer = podRetirerOf({ env: { agent37: null }, db: fakeInstanceDb({ rows: [row] }) })

    const unlinked = await retirer.unlink({ podSessionId: 'session-1', instanceId: 'i-old' })

    expect(unlinked).toBe(true)
    expect(row.sandboxInstanceId).toBeNull()
    expect(row.sandboxStatus).toBeNull()
  })

  it('leaves a row that links a newer instance', async () => {
    const row = instanceRowOf({ sandboxInstanceId: 'i-new' })
    const retirer = podRetirerOf({ env: { agent37: null }, db: fakeInstanceDb({ rows: [row] }) })

    const unlinked = await retirer.unlink({ podSessionId: 'session-1', instanceId: 'i-old' })

    expect(unlinked).toBe(false)
    expect(row.sandboxInstanceId).toBe('i-new')
  })
})
