import { describe, expect, it } from 'bun:test'

import { toCallId, toThreadId } from '@dltech/atlas-core'

import type { RemoteCalls } from '../../calls/remote-calls'
import { SessionRecord } from '../record/record-adapter'
import { makeRig, seedSession, SESSION, THREAD } from './holder-rig'

type Hello = { bootId: string; version: string }

const deferred = (): { promise: Promise<Hello>; resolve(): void } => {
  let resolve: () => void = () => undefined
  const promise = new Promise<Hello>((settle) => {
    resolve = () => settle({ bootId: 'boot-a', version: 'test' })
  })
  return { promise, resolve }
}

describe('a stop while a daemon dispatch waits for the pod link', () => {
  it('rejects with the abort instead of recording the dispatch after the stop', async () => {
    const rig = await makeRig({ runningShells: async () => 1 })
    await seedSession(rig)
    await rig.holder.start()
    await rig.post('start the runtime')
    await rig.wake()
    await rig.flush()
    const runtime = rig.runtimes[0]
    if (runtime === undefined) throw new Error('no runtime')
    const held = await rig.plane.currentLease({ sessionId: SESSION })
    const threadId = toThreadId(THREAD)
    const ready = deferred()
    const link = Object.create(runtime.remoteCalls) as RemoteCalls
    link.ready = () => ready.promise
    link.bootId = () => 'boot-a'
    const record = await SessionRecord.open({
      plane: rig.plane,
      threadId,
      epoch: held.lease.epoch,
      timers: rig.clock,
      remoteCalls: link,
      daemonTools: new Set(['bash']),
      nowIso: () => new Date(rig.clock.now()).toISOString(),
    })
    const stop = new AbortController()
    let settled = false
    const appending = record
      .append({
        threadId,
        runId: rig.ids.nextRunId(),
        drafts: [{ type: 'tool-dispatched', callId: toCallId('call-stopped'), name: 'bash' }],
        signal: stop.signal,
      })
      .finally(() => {
        settled = true
      })

    await rig.flush()
    expect(settled).toBe(false)

    const stopped = new Error('the operator stopped the turn')
    stop.abort(stopped)
    await expect(appending).rejects.toBe(stopped)

    ready.resolve()
    await rig.flush()
    const dispatched = (await rig.events()).filter((event) => event.type === 'tool-dispatched')
    expect(dispatched).toHaveLength(0)
  }, 15_000)
})
