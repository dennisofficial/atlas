import { afterEach, describe, expect, it } from 'bun:test'

import { toThreadId, type EventDraft, type RecordEvent } from '@dltech/atlas-core'
import {
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_CREW,
  EMPTY_MESSAGES,
  EMPTY_POD_RESOURCES,
  EMPTY_SESSIONS,
  EMPTY_WORKTREES,
  hostViewsOf,
  type PluginPodContext,
} from '@dltech/atlas-plugin-sdk'
import { podControlStub, podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { servicesCoreSlots } from '@dltech/atlas-plugin-services/core'
import { servicesPod } from '@dltech/atlas-plugin-services/pod'

import { fakePod, startFakePod, until } from '../../calls/__tests__/fake-pod'
import { FencedError } from '../../calls/errors'
import { RemoteCalls, systemTimers } from '../../calls/remote-calls'
import { pluginCallOf } from '../plugin-call'

const STAT = { op: 'stat', path: '/' } as const

const unhandled: unknown[] = []
const handleUnhandledRejection = (reason: unknown): void => {
  unhandled.push(reason)
}

const recordUnhandled = (): unknown[] => {
  unhandled.length = 0
  process.on('unhandledRejection', handleUnhandledRejection)
  return unhandled
}

afterEach(() => {
  process.off('unhandledRejection', handleUnhandledRejection)
})

const drained = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

const linkingCalls = async (): Promise<{ calls: RemoteCalls; pod: ReturnType<typeof fakePod> }> => {
  const pod = fakePod()
  const calls = new RemoteCalls({
    sessionId: 'session-1',
    token: 'token',
    connector: pod.connector,
    timers: { ...systemTimers, random: () => 0 },
    pingMs: 600_000,
    handshakeMs: 5_000,
    onFenced: () => {},
  })
  calls.open({ epoch: 1 })
  await until(() => pod.daemon.waiting)
  return { calls, pod }
}

const takenOverContext = (calls: RemoteCalls): PluginPodContext => {
  const log: RecordEvent[] = []
  const append = async (drafts: readonly EventDraft[]): Promise<void> => {
    for (const draft of drafts) {
      log.push({
        ...draft,
        id: `e${log.length + 1}`,
        seq: log.length + 1,
        threadId: toThreadId('t1'),
        at: '2026-12-05T20:57:00.000Z',
      } as unknown as RecordEvent)
    }
  }
  void append([{ type: 'service-started', serviceId: 'svc-1', command: 'bun dev', bootId: 'b1' }])
  return {
    control: podControlStub,
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    sessionId: 'session-1',
    append,
    notify: async () => {},
    ...podLogOf({
      views: hostViewsOf({ hostViews: servicesCoreSlots.hostViews, resources: [] }),
      events: () => log,
    }),
    call: pluginCallOf({ invoke: (call) => calls.invoke(call) }),
    live: () => undefined,
    onDaemonEvent: (listener) => calls.onEvent(listener),
    log: () => undefined,
  }
}

describe('releasing a session whose daemon link has work in flight', () => {
  it('rejects nothing unhandled when the link is up', async () => {
    const reasons = recordUnhandled()
    const pod = await startFakePod()
    pod.daemon.withholdAnswer = true
    const awaited = Promise.allSettled([
      pod.calls.invoke({ key: 'running', op: STAT }),
      pod.calls.invoke({ key: 'replayed', op: STAT, replayed: true }),
      pod.calls.ack({ key: 'acked' }),
      pod.calls.ackScope({ scopeKey: 'scope' }),
      pod.calls.ready(),
    ])
    await until(() => pod.daemon.running.has('running') && pod.daemon.answers.includes('replayed'))

    pod.calls.close('detached')
    const settled = await awaited
    await drained()

    expect(reasons).toEqual([])
    expect(settled[0]).toMatchObject({ status: 'rejected', reason: expect.any(FencedError) })
  })

  it('rejects nothing unhandled when the link never came up', async () => {
    const reasons = recordUnhandled()
    const { calls } = await linkingCalls()
    const awaited = Promise.allSettled([
      calls.invoke({ key: 'waiting', op: STAT }),
      calls.ack({ key: 'acked' }),
      calls.ackScope({ scopeKey: 'scope', count: 2 }),
      calls.ready(),
    ])

    calls.close('detached')
    const settled = await awaited
    await drained()

    expect(reasons).toEqual([])
    expect(settled[3]).toMatchObject({ status: 'rejected', reason: expect.any(FencedError) })
  })

  it('rejects nothing unhandled when the services take-over is still listing', async () => {
    const reasons = recordUnhandled()
    const pod = await startFakePod()
    servicesPod.hooks?.(takenOverContext(pod.calls))
    await until(() => pod.daemon.running.size === 2)

    pod.calls.close('detached')
    await drained()

    expect(reasons).toEqual([])
  })

  it('rejects nothing unhandled when the services resume is still listing', async () => {
    const reasons = recordUnhandled()
    const pod = await startFakePod()
    servicesPod.onDaemonReady?.({
      ctx: takenOverContext(pod.calls),
      hello: { bootId: 'boot-a', restart: true },
    })
    await until(() => pod.daemon.running.size === 2)

    pod.calls.close('detached')
    await drained()

    expect(reasons).toEqual([])
  })
})
