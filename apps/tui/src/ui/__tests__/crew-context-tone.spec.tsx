import { parseColor } from '@opentui/core'
import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'

import {
  type ContextToneThresholds,
  DEFAULT_CONTEXT_TONE_THRESHOLDS,
  EAgentStatus,
} from '@dltech/atlas-core'

import type { SidebarSubagent } from '../../store/subagent-row'
import { SubagentsSection } from '../components/sidebar/crew'
import { ContextToneThresholdsProvider } from '../context-tone-thresholds'
import { teardown } from '../markdown/__tests__/harness'
import { theme } from '../theme'

const WIDTH = 40

const rgbOf = (colour: { r: number; g: number; b: number }): string =>
  [colour.r, colour.g, colour.b].map((channel) => Math.round(channel * 255)).join(',')

const subagentAt = (args: { tokens: number; window: number }): SidebarSubagent => ({
  id: 's1',
  name: 'test-writer',
  status: EAgentStatus.Running,
  startedAt: '2026-01-01T00:00:00.000Z',
  endedAt: null,
  state: '1m 4s',
  model: 'Claude Haiku 4.5',
  selected: false,
  failureReason: null,
  context: args,
})

const inkOf = async (args: {
  tokens: number
  window: number
  reading: string
  thresholds?: ContextToneThresholds
}): Promise<string> => {
  const setup = await testRender(
    <ContextToneThresholdsProvider value={args.thresholds ?? DEFAULT_CONTEXT_TONE_THRESHOLDS}>
      <box flexDirection="column" width={WIDTH} height={10}>
        <SubagentsSection subagents={[subagentAt(args)]} cells={WIDTH} />
      </box>
    </ContextToneThresholdsProvider>,
    { width: WIDTH, height: 10 },
  )
  try {
    await setup.renderOnce()
    const span = setup
      .captureSpans()
      .lines.flatMap((line) => line.spans)
      .find((one) => one.text.includes(args.reading))
    return span === undefined ? 'missing' : rgbOf(span.fg)
  } finally {
    await teardown(setup)
  }
}

const ink = (colour: string): string => rgbOf(parseColor(colour))

describe('a sub-agent context reading', () => {
  it('stays neutral in a 1M window below 200k', async () => {
    expect(await inkOf({ tokens: 199_000, window: 1_000_000, reading: '199.0k' })).toBe(
      ink(theme.meta),
    )
  })

  it('turns yellow at 200k and red at 400k in a 1M window', async () => {
    expect(await inkOf({ tokens: 200_000, window: 1_000_000, reading: '200.0k' })).toBe(
      ink(theme.warn),
    )
    expect(await inkOf({ tokens: 400_000, window: 1_000_000, reading: '400.0k' })).toBe(
      ink(theme.error),
    )
  })

  it('turns yellow at 70% of a 200k window', async () => {
    expect(await inkOf({ tokens: 140_000, window: 200_000, reading: '140.0k' })).toBe(
      ink(theme.warn),
    )
  })

  it('reads the thresholds the operator set', async () => {
    const thresholds = { warnAtTokens: 50_000, dangerAtTokens: 60_000 }
    expect(await inkOf({ tokens: 68_000, window: 1_000_000, reading: '68.0k', thresholds })).toBe(
      ink(theme.error),
    )
  })
})
