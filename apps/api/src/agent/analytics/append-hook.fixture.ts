import { ControlPlane, type ControlTx } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import { chainEvents, toRunId, toThreadId, type RecordEventBody } from '@dltech/atlas-core'
import { ProductAnalytics } from '@dltech/atlas-observability'

import { analyticsAppendHook } from './append-hook'

export const NOW = '2026-11-19T12:00:00.000Z'
export const SESSION = 'session-1'
export const THREAD = 'thread-1'
export const USER = 'user-1'
export const PROJECT = 'proj-1'
const HOST = 9001

type Captured = { userId: string; event: string; properties: Record<string, unknown> }

export class FakeAnalytics extends ProductAnalytics {
  readonly captured: Captured[] = []
  fail = false

  capture(args: { userId: string; event: string; properties?: Record<string, unknown> }): void {
    if (this.fail) throw new Error('capture failed')
    this.captured.push({
      userId: args.userId,
      event: args.event,
      ...{ properties: args.properties ?? {} },
    })
  }

  async flush(): Promise<void> {}
}

export class CountingStore extends InMemoryControlStore {
  reads = 0

  override transact<T>(work: (tx: ControlTx) => Promise<T>): Promise<T> {
    return super.transact((tx) =>
      work(
        new Proxy(tx, {
          get: (target, property) => {
            if (property === 'readSession') {
              return (params: { sessionId: string }) => {
                this.reads += 1
                return target.readSession(params)
              }
            }
            const value = Reflect.get(target, property)
            return typeof value === 'function' ? value.bind(target) : value
          },
        }),
      ),
    )
  }
}

export const setup = () => {
  const analytics = new FakeAnalytics()
  const store = new CountingStore({ clock: () => NOW })
  store.markHostPresent(HOST)
  const plane = new ControlPlane({ store, appendHooks: [analyticsAppendHook(analytics)] })
  return { analytics, store, plane }
}

export const seed = async (plane: ControlPlane): Promise<number> => {
  await plane.createSession({
    sessionId: SESSION,
    userId: USER,
    projectId: PROJECT,
    mainThreadId: THREAD,
  })
  const lease = await plane.grant({ sessionId: SESSION, hostId: HOST })
  return lease.epoch
}

export const append = async (
  plane: ControlPlane,
  epoch: number,
  bodies: readonly RecordEventBody[],
) => {
  const outcome = await plane.append({
    threadId: THREAD,
    epoch,
    events: chainEvents({
      threadId: toThreadId(THREAD),
      runId: toRunId('run-1'),
      epoch,
      at: NOW,
      bodies,
      from: await plane.head({ threadId: THREAD }),
    }),
  })
  if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
  return outcome
}
