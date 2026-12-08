import { describe, expect, test } from 'bun:test'
import { ATLAS_SETTINGS, ESettingId, isChatModelSetting } from '../registry'
import { ESettingPage } from '../definition'
import { ESettingKind } from '../value'

const ROWLESS_IDS: readonly string[] = [
  ESettingId.SandboxImage,
  ESettingId.SandboxVcpus,
  ESettingId.SandboxMemoryGb,
  ESettingId.SandboxDiskGb,
  ESettingId.CloudUrl,
]

const rowCountOf = (id: string): number => ATLAS_SETTINGS.filter((row) => row.id === id).length

describe('the settings registry', () => {
  test('defines one row per setting id, apart from the rowless ids', () => {
    const rowCounts = Object.values(ESettingId).map((id) => ({ id, rows: rowCountOf(id) }))

    expect(rowCounts.filter((entry) => entry.rows !== 1).map((entry) => entry.id)).toEqual(
      ROWLESS_IDS,
    )
    expect(ATLAS_SETTINGS).toHaveLength(rowCounts.length - ROWLESS_IDS.length)
  })

  test('lists the pages in one run each, in page order', () => {
    const runs = ATLAS_SETTINGS.map((row) => row.page).filter(
      (page, index, pages) => page !== pages[index - 1],
    )

    expect(runs).toEqual([
      ESettingPage.General,
      ESettingPage.Appearance,
      ESettingPage.Models,
      ESettingPage.Hidden,
      ESettingPage.Experimental,
    ])
  })

  test('treats the classifier model as the one non-chat model row', () => {
    const nonChatModels = ATLAS_SETTINGS.filter(
      (row) => row.kind === ESettingKind.Model && !isChatModelSetting(row),
    ).map((row) => row.id)

    expect(nonChatModels).toEqual([ESettingId.ClassifierModel])
  })
})
