import { describe, expect, it } from 'bun:test'

import { CLOUD_SYNC_KIND, ECloudSyncKey, cloudSyncFactsOf, cloudSyncedOf } from '../cloud-sync'

const fact = (key: string, value: unknown, kind = CLOUD_SYNC_KIND) => ({ key, kind, value })

describe('cloudSyncedOf', () => {
  it('reads the latest version recorded for each key', () => {
    const synced = cloudSyncedOf([
      fact(ECloudSyncKey.Files, { version: '1:10', detail: [{ path: 'a' }] }),
      fact(ECloudSyncKey.Signing, { version: '1:5' }),
      fact(ECloudSyncKey.Files, { version: '2:20' }),
    ])
    expect(synced).toEqual({
      [ECloudSyncKey.Files]: { version: '2:20' },
      [ECloudSyncKey.Signing]: { version: '1:5' },
    })
  })

  it('ignores other kinds, unknown keys and malformed values', () => {
    expect(
      cloudSyncedOf([
        fact(ECloudSyncKey.Files, { version: '1:1' }, 'base'),
        fact('cloud-sync:other', { version: '1:1' }),
        fact(ECloudSyncKey.Signing, { version: 3 }),
        fact(ECloudSyncKey.Signing, 'x'),
      ]),
    ).toEqual({})
  })
})

describe('cloudSyncFactsOf', () => {
  it('drafts one fact per entry, keyed and tagged for the fold', () => {
    const drafts = cloudSyncFactsOf({ [ECloudSyncKey.Files]: { version: '1:1', detail: [] } })
    expect(drafts).toEqual([
      {
        type: 'fact-recorded',
        key: ECloudSyncKey.Files,
        kind: CLOUD_SYNC_KIND,
        value: { version: '1:1', detail: [] },
      },
    ])
    expect(cloudSyncedOf(drafts)).toEqual({ [ECloudSyncKey.Files]: { version: '1:1', detail: [] } })
  })

  it('drafts nothing for nothing', () => {
    expect(cloudSyncFactsOf(undefined)).toEqual([])
    expect(cloudSyncFactsOf({})).toEqual([])
  })
})
