import { describe, expect, it } from 'bun:test'

import { ECloudSyncKey, toThreadId, type CloudSynced } from '@dltech/atlas-core'

import { cloudSyncHooksOf } from '../cloud-sync-hook'
import type { SessionRecord } from '../record/record-adapter'
import { THREAD } from './turn-log-fixture'

const FILES: CloudSynced = { [ECloudSyncKey.Files]: { version: '2:20', detail: [] } }

type Fact = { key: string; kind: string; value?: unknown }

const recordOf = () => {
  const facts: Fact[] = []
  const record = {
    eventCache: () => ({ bookkeeping: () => ({ factsWithPrefix: () => [...facts] }) }),
  } as unknown as Pick<SessionRecord, 'eventCache'>
  return { record, facts }
}

const threadHooksOf = (args: {
  record: Pick<SessionRecord, 'eventCache'>
  facts: Fact[]
  mounts: { running: number; most: number; count: number }
}) =>
  cloudSyncHooksOf({
    record: args.record,
    syncCloud: async ({ recorded }) => {
      if (recorded[ECloudSyncKey.Files]?.version === '2:20') return undefined
      const { mounts } = args
      mounts.count += 1
      mounts.running += 1
      mounts.most = Math.max(mounts.most, mounts.running)
      await Bun.sleep(1)
      mounts.running -= 1
      return FILES
    },
    append: async (drafts) => {
      for (const { key, kind, value } of drafts) args.facts.push({ key, kind, value })
    },
    podReady: () => true,
  })

const startTurn = (hooks: ReturnType<typeof threadHooksOf>): Promise<unknown> =>
  hooks.beforeTurn.run({ threadId: toThreadId(THREAD), projectDirectory: '/work' })

describe('cloud sync across the threads of one session', () => {
  it('pushes a changed version once when several threads start a turn together', async () => {
    const { record, facts } = recordOf()
    const mounts = { running: 0, most: 0, count: 0 }
    const threads = [1, 2, 3].map(() => threadHooksOf({ record, facts, mounts }))

    await Promise.all(threads.map(startTurn))

    expect(mounts.most).toBe(1)
    expect(mounts.count).toBe(1)
    expect(facts).toHaveLength(1)
  })

  it('does not make one session wait for another', async () => {
    const mounts = { running: 0, most: 0, count: 0 }
    const sessions = [1, 2].map(() => threadHooksOf({ ...recordOf(), mounts }))

    await Promise.all(sessions.map(startTurn))

    expect(mounts.most).toBe(2)
  })
})
