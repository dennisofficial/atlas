import {
  type AccountUsage,
  DEFAULT_CONTEXT_TONE_THRESHOLDS,
  EUsageWindow,
} from '@dltech/atlas-core'
import type { UsageReportDto } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import {
  type ContextMeter,
  contextLabelOf,
  EPopoverTone,
  popoverSectionsOf,
  ringPercentOf,
  ringToneOf,
  shownUsageOf,
} from '../context-reading'

const CONTEXT: ContextMeter = { used: 22_000, window: 200_000 }
const MILLION = 1_000_000
const thresholds = DEFAULT_CONTEXT_TONE_THRESHOLDS

const PLAN: AccountUsage = {
  [EUsageWindow.FiveHour]: { utilization: 68, resetsAt: null },
  [EUsageWindow.SevenDay]: { utilization: 41, resetsAt: null },
}

const REPORT: UsageReportDto = {
  accountId: null,
  label: null,
  metered: true,
  fetchedAt: null,
  ...PLAN,
}

describe('ringPercentOf', () => {
  it('reads the share of the window the context takes', () => {
    expect(ringPercentOf(CONTEXT)).toBe(11)
  })

  it('reads nothing before the window is measured', () => {
    expect(ringPercentOf(null)).toBeNull()
    expect(ringPercentOf({ used: null, window: 200_000 })).toBeNull()
    expect(ringPercentOf({ used: 1_000, window: null })).toBeNull()
  })
})

describe('ringToneOf', () => {
  const toneAt = (args: { used: number | null; window: number | null }) =>
    ringToneOf({ context: args, thresholds })

  it('turns yellow at 200k and red at 400k on a 1M window', () => {
    expect(toneAt({ used: 199_000, window: MILLION })).toBe(EPopoverTone.Foreground)
    expect(toneAt({ used: 200_000, window: MILLION })).toBe(EPopoverTone.Warning)
    expect(toneAt({ used: 412_000, window: MILLION })).toBe(EPopoverTone.Destructive)
  })

  it('turns yellow at 70% and red at 90% of a 200k window', () => {
    expect(toneAt({ used: 139_000, window: 200_000 })).toBe(EPopoverTone.Foreground)
    expect(toneAt({ used: 140_000, window: 200_000 })).toBe(EPopoverTone.Warning)
    expect(toneAt({ used: 180_000, window: 200_000 })).toBe(EPopoverTone.Destructive)
  })

  it('keeps only the percentages when both token thresholds are zero', () => {
    const off = { warnAtTokens: 0, dangerAtTokens: 0 }
    const toneOff = (used: number) =>
      ringToneOf({ context: { used, window: MILLION }, thresholds: off })
    expect(toneOff(412_000)).toBe(EPopoverTone.Foreground)
    expect(toneOff(700_000)).toBe(EPopoverTone.Warning)
    expect(toneOff(900_000)).toBe(EPopoverTone.Destructive)
  })

  it('stays muted before the context is measured', () => {
    expect(ringToneOf({ context: null, thresholds })).toBe(EPopoverTone.Muted)
    expect(toneAt({ used: null, window: MILLION })).toBe(EPopoverTone.Muted)
  })
})

describe('contextLabelOf', () => {
  it('names the ring for a reader who cannot see it', () => {
    expect(contextLabelOf(CONTEXT)).toBe('Context 11%')
    expect(contextLabelOf(null)).toBe('Context not measured yet')
  })
})

describe('shownUsageOf', () => {
  it('keeps a metered report and hides an unmetered one', () => {
    expect(shownUsageOf(REPORT)).toBe(REPORT)
    expect(shownUsageOf({ ...REPORT, metered: false })).toBeNull()
    expect(shownUsageOf(null)).toBeNull()
  })
})

describe('popoverSectionsOf', () => {
  const NOW = Date.parse('2026-11-27T10:00:00.000Z')
  const RESETTING: AccountUsage = {
    [EUsageWindow.FiveHour]: { utilization: 68, resetsAt: '2026-11-27T12:14:00.000Z' },
    [EUsageWindow.SevenDay]: { utilization: 41, resetsAt: null },
  }

  it('reads the context as a meter with its token counts and next colour', () => {
    const [section] = popoverSectionsOf({ context: CONTEXT, thresholds, usage: null, now: NOW })
    expect(section).toEqual({
      key: 'context',
      title: null,
      meters: [
        {
          key: 'context',
          label: 'Context window',
          value: '11%',
          fraction: 0.11,
          detail: '22k of 200k, yellow from 140k',
          tone: EPopoverTone.Foreground,
        },
      ],
    })
  })

  it('explains a red ring on a million-token window', () => {
    const [section] = popoverSectionsOf({
      context: { used: 412_000, window: MILLION },
      thresholds,
      usage: null,
      now: NOW,
    })
    expect(section?.meters[0]).toMatchObject({
      detail: '412k of 1M, red from 400k',
      tone: EPopoverTone.Destructive,
    })
  })

  it('names the red step once the ring is yellow', () => {
    const [section] = popoverSectionsOf({
      context: { used: 340_000, window: MILLION },
      thresholds,
      usage: null,
      now: NOW,
    })
    expect(section?.meters[0]).toMatchObject({
      detail: '340k of 1M, red from 400k',
      tone: EPopoverTone.Warning,
    })
  })

  it('groups each plan window under plan usage with its reset', () => {
    const sections = popoverSectionsOf({ context: CONTEXT, thresholds, usage: RESETTING, now: NOW })
    expect(sections.map((section) => section.title)).toEqual([null, 'Plan usage'])
    expect(sections[1]?.meters.map((meter) => [meter.label, meter.value, meter.detail])).toEqual([
      ['5-hour limit', '68%', 'Resets in 2h14m'],
      ['7-day limit', '41%', null],
    ])
  })

  it('colours each meter by its own band', () => {
    const sections = popoverSectionsOf({ context: CONTEXT, thresholds, usage: PLAN, now: NOW })
    expect(sections.flatMap((section) => section.meters.map((meter) => meter.tone))).toEqual([
      EPopoverTone.Foreground,
      EPopoverTone.Warning,
      EPopoverTone.Foreground,
    ])
  })

  it('shows only the context when no plan reading is known', () => {
    expect(popoverSectionsOf({ context: CONTEXT, thresholds, usage: null, now: NOW })).toHaveLength(
      1,
    )
  })

  it('shows an empty muted meter before the context is measured', () => {
    const [section] = popoverSectionsOf({ context: null, thresholds, usage: null, now: NOW })
    expect(section?.meters[0]).toMatchObject({
      value: '—',
      fraction: 0,
      detail: 'Not measured yet',
      tone: EPopoverTone.Muted,
    })
  })
})
