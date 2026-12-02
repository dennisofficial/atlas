import { ECloudSyncKey, toThreadId, type CloudSynced } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { WorkspaceGate } from '../../calls/workspace-gate'
import { cloudSyncHooksOf } from '../cloud-sync-hook'
import type { PrepareResult } from '../ports'
import type { SessionRecord } from '../record/record-adapter'
import { THREAD } from './turn-log-fixture'

const FILES: CloudSynced = { [ECloudSyncKey.Files]: { version: '2:20', detail: [] } }

const wakingGateOf = () => {
  const gate = new WorkspaceGate()
  let settle: (result: PrepareResult) => void = () => undefined
  gate.arm(
    new Promise<PrepareResult>((resolve) => {
      settle = resolve
    }),
  )
  return {
    gate,
    prepare: () => settle({ ok: true }),
    fail: (reason: string) => settle({ ok: false, reason }),
  }
}

const hooksOf = (args: { gate: WorkspaceGate; pushes: CloudSynced[] }) => {
  const appended: unknown[] = []
  const hooks = cloudSyncHooksOf({
    record: {
      eventCache: () => ({ bookkeeping: () => ({ factsWithPrefix: () => [] }) }),
    } as unknown as Pick<SessionRecord, 'eventCache'>,
    syncCloud: async ({ recorded }) => {
      args.pushes.push(recorded)
      return FILES
    },
    append: async (drafts) => {
      appended.push(...drafts)
    },
    podReady: () => args.gate.settled === 'prepared',
    gate: args.gate,
  })
  return { hooks, appended }
}

const beforeTurn = (hooks: ReturnType<typeof hooksOf>['hooks']): Promise<unknown> =>
  hooks.beforeTurn.run({ threadId: toThreadId(THREAD), projectDirectory: '/work' })

const flushed = async (): Promise<void> => {
  for (let pass = 0; pass < 5; pass += 1) await Promise.resolve()
}

describe('cloud sync when the turn starts while the sandbox wakes', () => {
  it('returns at once and pushes once the workspace prepares', async () => {
    const waking = wakingGateOf()
    const pushes: CloudSynced[] = []
    const { hooks, appended } = hooksOf({ gate: waking.gate, pushes })

    await beforeTurn(hooks)
    expect(pushes).toHaveLength(0)

    waking.prepare()
    await waking.gate.result
    await flushed()

    expect(pushes).toHaveLength(1)
    expect(appended).toHaveLength(1)
  })

  it('pushes nothing when the wake fails', async () => {
    const waking = wakingGateOf()
    const pushes: CloudSynced[] = []
    const { hooks, appended } = hooksOf({ gate: waking.gate, pushes })

    await beforeTurn(hooks)
    waking.fail('agent37 never answered')
    await waking.gate.result
    await flushed()

    expect(pushes).toHaveLength(0)
    expect(appended).toHaveLength(0)
  })
})
