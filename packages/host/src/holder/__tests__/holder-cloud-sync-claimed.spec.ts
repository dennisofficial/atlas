import { describe, expect, it } from 'bun:test'

import { ECloudSyncKey, cloudSyncFactsOf, toThreadId, type CloudSynced } from '@dltech/atlas-core'

import { cloudSyncHooksOf } from '../cloud-sync-hook'
import { RecordCache } from '../record/record-cache'
import { BIG_VALUE, seedWithBigFact } from '../record/__tests__/spilled-fact-fixtures'
import { THREAD, openThread } from '../record/__tests__/resume-fixtures'

const CURRENT = { files: '2:20', signing: '1:1' }

const runBeforeTurn = async (args: { cache: RecordCache }) => {
  const seen: CloudSynced[] = []
  const appended: unknown[] = []
  const hooks = cloudSyncHooksOf({
    record: { eventCache: () => args.cache },
    syncCloud: async ({ recorded }) => {
      seen.push(recorded)
      const changed: CloudSynced = {
        ...(recorded[ECloudSyncKey.Files]?.version === CURRENT.files
          ? {}
          : { [ECloudSyncKey.Files]: { version: CURRENT.files, detail: BIG_VALUE.detail } }),
        ...(recorded[ECloudSyncKey.Signing]?.version === CURRENT.signing
          ? {}
          : { [ECloudSyncKey.Signing]: { version: CURRENT.signing } }),
      }
      return Object.keys(changed).length === 0 ? undefined : changed
    },
    append: async (drafts) => {
      appended.push(...drafts)
    },
    podReady: () => true,
  })
  await hooks.beforeTurn.run({ threadId: toThreadId(THREAD), projectDirectory: '/work' })
  return { seen, appended }
}

describe('cloud sync after claiming from a checkpoint', () => {
  it('neither pushes nor records facts when the cloud state is unchanged', async () => {
    const { plane, epoch } = await openThread()
    await seedWithBigFact({
      plane,
      epoch,
      facts: [
        { key: ECloudSyncKey.Files, kind: 'cloud-sync', value: BIG_VALUE },
        { key: ECloudSyncKey.Signing, kind: 'cloud-sync', value: { version: CURRENT.signing } },
      ],
    })
    const cache = await RecordCache.load({ plane, threadId: THREAD })
    expect(cache.loadedFromFold()).toBe(false)

    const { seen, appended } = await runBeforeTurn({ cache })

    expect(seen[0]?.[ECloudSyncKey.Files]).toEqual(BIG_VALUE)
    expect(appended).toEqual([])
  })

  it('records the pushed state when the claimed record holds none', async () => {
    const { plane, epoch } = await openThread()
    await seedWithBigFact({ plane, epoch, facts: [] })
    const cache = await RecordCache.load({ plane, threadId: THREAD })

    const first = await runBeforeTurn({ cache })

    expect(first.appended).toEqual(
      cloudSyncFactsOf({
        [ECloudSyncKey.Files]: { version: CURRENT.files, detail: BIG_VALUE.detail },
        [ECloudSyncKey.Signing]: { version: CURRENT.signing },
      }),
    )
  })
})
