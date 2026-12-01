import { EAuthor, EEntryKind, type SandboxWakeEntry } from '@dltech/atlas-client/transcript'
import { ESandboxWakeState } from '@dltech/atlas-core'
import { testRender } from '@opentui/react/test-utils'
import { afterAll, describe, expect, test } from 'bun:test'

import { SandboxWakeBlock } from '../sandbox-wake-block'

type Setup = Awaited<ReturnType<typeof testRender>>

const mounted: Setup[] = []

afterAll(() => {
  for (const setup of mounted) setup.renderer.destroy()
})

const entryOf = (extra: Partial<SandboxWakeEntry>): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'w1',
  text: 'Waking sandbox…',
  state: ESandboxWakeState.Waking,
  provider: 'agent37',
  startedAt: '2026-11-30T10:00:00.000Z',
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  ...extra,
})

const frameOf = async (args: { entry: SandboxWakeEntry; expanded?: boolean }): Promise<string> => {
  const setup = await testRender(
    <SandboxWakeBlock entry={args.entry} width={80} expanded={args.expanded ?? false} />,
    { width: 80, height: 12 },
  )
  mounted.push(setup)
  await setup.flush()
  return setup.captureCharFrame()
}

describe('the wake row in the TUI', () => {
  test('says the sandbox is waking while the wake runs', async () => {
    expect(await frameOf({ entry: entryOf({}) })).toContain('Waking sandbox…')
  })

  test('counts the wake from the instant the record carries', async () => {
    const startedAt = new Date(Date.now() - 12_000).toISOString()
    expect(await frameOf({ entry: entryOf({ startedAt }) })).toMatch(/Waking sandbox… \d+ s/)
  })

  test('says how long the wake took once ready', async () => {
    const frame = await frameOf({
      entry: entryOf({
        text: 'Woke sandbox in 89 s',
        state: ESandboxWakeState.Ready,
        durationMs: 89_000,
      }),
    })
    expect(frame).toContain('Woke sandbox in 89 s')
  })

  test('offers the report on a failed wake and shows it when expanded', async () => {
    const entry = entryOf({
      text: 'Sandbox wake failed',
      state: ESandboxWakeState.Failed,
      reason: 'timed out after 300 s',
      report: 'session s1',
    })

    const closed = await frameOf({ entry })
    expect(closed).toContain('Sandbox wake failed')
    expect(closed).toContain('↵ report')
    expect(closed).not.toContain('session s1')

    const open = await frameOf({ entry, expanded: true })
    expect(open).toContain('timed out after 300 s')
    expect(open).toContain('session s1')
  })

  test('says the wake was interrupted', async () => {
    const frame = await frameOf({
      entry: entryOf({ text: 'Sandbox wake interrupted', state: ESandboxWakeState.Interrupted }),
    })
    expect(frame).toContain('Sandbox wake interrupted')
  })
})
