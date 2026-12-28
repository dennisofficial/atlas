import { EMcpTaskEndReason, EMcpTaskOutcome, EMcpTaskStatus } from '@dltech/atlas-core'
import { EMcpToken } from '@dltech/atlas-plugin-sdk'
import { beforeEach, describe, expect, it } from 'bun:test'

import { checkMcpTask } from '../check'
import { NOW, harnessOf, rowOf, stubFetch } from './check-harness'

describe('a check that meets a token problem', () => {
  let fetched: ReturnType<typeof stubFetch> | undefined

  beforeEach(() => {
    fetched?.restore()
    fetched = undefined
  })

  it('keeps the task open with the reason when the token is unavailable, then polls with the fresh one', async () => {
    fetched = stubFetch(() => ({ status: 'working' }))
    let tokens = 0
    try {
      const harness = harnessOf({
        token: async () => {
          tokens += 1
          return tokens === 1
            ? { kind: EMcpToken.Unavailable, reason: 'the grant expired' }
            : { kind: EMcpToken.Granted, accessToken: 'fresh-token' }
        },
      })
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })
      expect(fetched.requests).toEqual([])
      expect(harness.updates[0]).toMatchObject({
        statusMessage: 'the grant expired',
        nextPollAt: new Date(NOW + 30_000).toISOString(),
      })
      expect(harness.updates[0]?.unknownSince).toBeNull()

      await checkMcpTask({
        task: rowOf({ unknownSince: new Date(NOW).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })
      expect(fetched.requests).toHaveLength(1)
      expect(fetched.requests[0]?.headers['authorization']).toBe('Bearer fresh-token')
      expect(fetched.requests[0]?.body['method']).toBe('tasks/get')
    } finally {
      fetched.restore()
    }
  })

  it('follows a task on a server without an OAuth grant, sending no bearer', async () => {
    fetched = stubFetch(() => ({ status: 'working', statusMessage: 'indexing' }))
    try {
      const harness = harnessOf({ token: async () => ({ kind: EMcpToken.SignIn }) })
      await checkMcpTask({ task: rowOf(), owner: 'owner-1', deps: harness.deps })

      expect(fetched.requests).toHaveLength(1)
      expect(fetched.requests[0]?.headers['authorization']).toBeUndefined()
      expect(fetched.requests[0]?.body['method']).toBe('tasks/get')
      expect(harness.updates[0]).toMatchObject({
        status: EMcpTaskStatus.Working,
        statusMessage: 'indexing',
      })
      expect(harness.finished).toEqual([])
    } finally {
      fetched.restore()
    }
  })

  it('asks for the token again once when the server refuses the first one', async () => {
    const seen: (string | null)[] = []
    const rotating = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: (request) => {
        seen.push(request.headers.get('authorization'))
        return new Response('expired', { status: 401 })
      },
    })
    const url = `http://127.0.0.1:${rotating.port}/mcp`
    let asked = 0
    try {
      const harness = harnessOf({
        url,
        token: async () => {
          asked += 1
          return { kind: EMcpToken.Granted, accessToken: `token-${asked}` }
        },
      })
      await checkMcpTask({ task: rowOf({ serverUrl: url }), owner: 'owner-1', deps: harness.deps })

      expect(seen).toEqual(['Bearer token-1', 'Bearer token-2'])
    } finally {
      await rotating.stop(true)
    }
  })

  it('says the server needs a sign-in when it refuses a check', async () => {
    const refusing = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () => new Response('no', { status: 401 }),
    })
    const url = `http://127.0.0.1:${refusing.port}/mcp`
    try {
      const harness = harnessOf({ token: async () => ({ kind: EMcpToken.SignIn }), url })
      await checkMcpTask({
        task: rowOf({ serverUrl: url }),
        owner: 'owner-1',
        deps: harness.deps,
      })

      expect(harness.finished).toEqual([])
      expect(harness.updates[0]).toMatchObject({
        statusMessage: 'Needs a sign-in',
        nextPollAt: new Date(NOW + 30_000).toISOString(),
      })
    } finally {
      await refusing.stop(true)
    }
  })

  it('ends a task open for seven days while the sign-in still fails', async () => {
    fetched = stubFetch(() => ({ status: 'working' }))
    try {
      const harness = harnessOf({
        token: async () => ({ kind: EMcpToken.Unavailable, reason: 'the grant expired' }),
      })
      await checkMcpTask({
        task: rowOf({ startedAt: new Date(NOW - 8 * 24 * 60 * 60_000).toISOString() }),
        owner: 'owner-1',
        deps: harness.deps,
      })

      expect(fetched.requests).toEqual([])
      expect(harness.updates).toEqual([])
      expect(harness.finished[0]).toMatchObject({
        outcome: EMcpTaskOutcome.Unknown,
        reason: EMcpTaskEndReason.Expired,
      })
    } finally {
      fetched.restore()
    }
  })
})
