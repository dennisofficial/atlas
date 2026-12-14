import { toThreadId, type CloudSynced } from '@dltech/atlas-core'
import { ECloudSyncPhase, ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { describe, expect, it } from 'bun:test'

import { cloudSyncHooksOf } from '../cloud-sync-hook'
import type { SessionRecord } from '../record/record-adapter'
import { THREAD } from './turn-log-fixture'

const heldPush = () => {
  let release: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  return { held, release: () => release() }
}

const hooksOf = (args: { trace: RecordingTracer; sync: () => Promise<CloudSynced | undefined> }) =>
  cloudSyncHooksOf({
    record: {
      eventCache: () => ({ bookkeeping: () => ({ factsWithPrefix: () => [] }) }),
    } as unknown as Pick<SessionRecord, 'eventCache'>,
    syncCloud: args.sync,
    append: async () => undefined,
    podReady: () => true,
    trace: args.trace,
  })

const inHook = (args: { trace: RecordingTracer; run: () => Promise<unknown> }) =>
  args.trace.span({ name: ESpan.Hook, root: true, fields: { hook: 'cloud-sync' }, run: args.run })

const beforeTurnOf = (hooks: ReturnType<typeof hooksOf>) => () =>
  hooks.beforeTurn.run({ threadId: toThreadId(THREAD), projectDirectory: '/work' })

describe('cloud sync hook spans', () => {
  it('records no queue span when no other push runs', async () => {
    const trace = new RecordingTracer()
    const hooks = hooksOf({ trace, sync: async () => undefined })

    await inHook({ trace, run: beforeTurnOf(hooks) })

    expect(trace.named(ESpan.CloudSync)).toEqual([])
  })

  it('records the wait behind a running push as a queue span under the hook', async () => {
    const trace = new RecordingTracer()
    const first = heldPush()
    let calls = 0
    const hooks = hooksOf({
      trace,
      sync: async () => {
        calls += 1
        if (calls === 1) await first.held
        return undefined
      },
    })
    const running = beforeTurnOf(hooks)()

    const waiting = inHook({ trace, run: beforeTurnOf(hooks) })
    first.release()
    await Promise.all([running, waiting])

    const [queue] = trace.named(ESpan.CloudSync)
    expect(trace.named(ESpan.CloudSync)).toHaveLength(1)
    expect(queue?.fields.phase).toBe(ECloudSyncPhase.Queue)
    expect(queue?.parent?.name).toBe(ESpan.Hook)
    expect(queue?.ended).toBe(true)
    expect(calls).toBe(2)
  })
})
