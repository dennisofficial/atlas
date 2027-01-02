import { describe, expect, it } from 'bun:test'
import { browserInputSchema, EBrowserPlace } from '@dltech/atlas-protocol/mac-link'

import type { BrowserActor, BrowserRunArgs, BrowserRunResult, SandboxActor } from '../browser-port'
import { placedBrowserOf, SANDBOX_TABS_GRACE_MS } from '../placed-browser'
import { runArgs } from './mac-browser-control.fixture'

const PUBLIC = { action: 'open', url: 'https://example.com/' }
const TABS = { action: 'tabs' }

const answeringMac = (reply: BrowserRunResult = { ok: true, message: 'Mac did it' }) => {
  const runs: BrowserRunArgs[] = []
  const mac: BrowserActor = {
    run: async (args) => {
      runs.push(args)
      return reply
    },
  }
  return { mac, runs }
}

const asleepPod = () => {
  const asked: AbortSignal[] = []
  const sandbox: SandboxActor = {
    isAvailable: ({ signal }) => {
      asked.push(signal)
      return new Promise<boolean>(() => undefined)
    },
    run: async () => ({ ok: true, message: 'never asked' }),
  }
  return { sandbox, asked }
}

const slowTabs = (args: { delayMs: number }) => {
  const signals: AbortSignal[] = []
  const sandbox: SandboxActor = {
    isAvailable: async () => true,
    run: async ({ signal }) => {
      signals.push(signal)
      await Bun.sleep(args.delayMs)
      return { ok: true, message: 'Open tabs: sbx-a1b2c3 localhost' }
    },
  }
  return { sandbox, signals }
}

const run = (args: {
  mac: BrowserActor
  sandbox: SandboxActor
  input: Record<string, unknown>
  tabsGraceMs?: number
}) =>
  placedBrowserOf({
    mac: args.mac,
    sandbox: args.sandbox,
    tabsGraceMs: args.tabsGraceMs,
  }).run({ ...runArgs(), input: browserInputSchema.parse(args.input) })

describe('a sandbox that is slow to answer', () => {
  it('is not asked at all for an open the Mac takes', async () => {
    const { mac, runs } = answeringMac()
    const { sandbox, asked } = asleepPod()

    const result = await run({ mac, sandbox, input: PUBLIC })

    expect(result).toEqual({ ok: true, message: 'Mac did it', place: EBrowserPlace.Mac })
    expect(runs).toHaveLength(1)
    expect(asked).toHaveLength(0)
  }, 2_000)

  it('does not hold the Mac tab list longer than the grace', async () => {
    const { mac } = answeringMac()
    const { sandbox } = asleepPod()
    const started = performance.now()

    const result = await run({ mac, sandbox, input: TABS, tabsGraceMs: 50 })

    expect(performance.now() - started).toBeLessThan(1_000)
    expect(result).toEqual({
      ok: true,
      message:
        'On the Mac: Mac did it\nIn the sandbox: its browser did not answer in time, so its tabs are not listed. Call tabs again to see them.',
    })
    expect(SANDBOX_TABS_GRACE_MS).toBe(2_000)
  }, 2_000)

  it('stops the list it gave up on', async () => {
    const { mac } = answeringMac()
    const { sandbox, signals } = slowTabs({ delayMs: 500 })

    await run({ mac, sandbox, input: TABS, tabsGraceMs: 20 })

    expect(signals[0]?.aborted).toBe(true)
  })

  it('is listed when it answers inside the grace', async () => {
    const { mac } = answeringMac()
    const { sandbox } = slowTabs({ delayMs: 20 })

    const result = await run({ mac, sandbox, input: TABS, tabsGraceMs: 1_000 })

    expect(result.message).toBe(
      'On the Mac: Mac did it\nIn the sandbox: Open tabs: sbx-a1b2c3 localhost',
    )
  })

  it('is waited for when the Mac is away, because it is all there is', async () => {
    const { mac } = answeringMac({ ok: false, message: 'not connected', unreached: true })
    const { sandbox } = slowTabs({ delayMs: 100 })

    const result = await run({ mac, sandbox, input: TABS, tabsGraceMs: 10 })

    expect(result.message).toContain('In the sandbox: Open tabs: sbx-a1b2c3 localhost')
    expect(result.ok).toBe(true)
  })
})
