import { describe, expect, it } from 'bun:test'
import {
  browserInputSchema,
  EBrowserPlace,
  type BrowserInput,
} from '@dltech/atlas-protocol/mac-link'

import type { BrowserActor, BrowserRunArgs, BrowserRunResult, SandboxActor } from '../browser-port'
import {
  MAC_FALLBACK_REACH_MS,
  placedBrowserOf,
  SANDBOX_FALLBACK_NOTICE,
  SANDBOX_TABS_GRACE_MS,
  SANDBOX_UNAVAILABLE_MESSAGE,
} from '../placed-browser'
import { runArgs } from './mac-browser-control.fixture'

class FakeMac implements BrowserActor {
  readonly runs: BrowserRunArgs[] = []

  constructor(private readonly reply: BrowserRunResult = { ok: true, message: 'Mac did it' }) {}

  async run(args: BrowserRunArgs): Promise<BrowserRunResult> {
    this.runs.push(args)
    return this.reply
  }
}

class FakeSandbox implements SandboxActor {
  readonly runs: BrowserRunArgs[] = []

  constructor(
    private readonly reply: BrowserRunResult = { ok: true, message: 'Sandbox did it' },
    private readonly available = true,
  ) {}

  async isAvailable(): Promise<boolean> {
    return this.available
  }

  async run(args: BrowserRunArgs): Promise<BrowserRunResult> {
    this.runs.push(args)
    return this.reply
  }
}

const AWAY: BrowserRunResult = { ok: false, message: 'not connected', unreached: true }

const parsed = (input: Record<string, unknown>): BrowserInput => browserInputSchema.parse(input)

const ran = async (args: {
  input: Record<string, unknown>
  mac?: FakeMac
  sandbox?: FakeSandbox
}) => {
  const mac = args.mac ?? new FakeMac()
  const sandbox = args.sandbox ?? new FakeSandbox()
  const result = await placedBrowserOf({ mac, sandbox }).run({
    ...runArgs(),
    input: parsed(args.input),
  })
  return { result, mac, sandbox }
}

const PUBLIC = { action: 'open', url: 'https://example.com/' }
const LOCAL = { action: 'open', url: 'http://localhost:3000/' }
const SANDBOX_CLICK = { action: 'click', tabId: 'sbx-a1b2c3', ref: 'e1' }
const MAC_CLICK = { action: 'click', tabId: 'tab-1', ref: 'e1' }

describe('a browser open', () => {
  it('goes to the Mac first, with the shorter wait', async () => {
    const { result, mac, sandbox } = await ran({ input: PUBLIC })

    expect(result).toEqual({ ok: true, message: 'Mac did it', place: EBrowserPlace.Mac })
    expect(mac.runs.map((run) => run.reachWithinMs)).toEqual([MAC_FALLBACK_REACH_MS])
    expect(MAC_FALLBACK_REACH_MS).toBe(8_000)
    expect(sandbox.runs).toHaveLength(0)
  })

  it('runs in the sandbox, once and signed out, when the call never reached the Mac', async () => {
    const { result, mac, sandbox } = await ran({ input: PUBLIC, mac: new FakeMac(AWAY) })

    expect(result).toEqual({
      ok: true,
      message: 'Sandbox did it',
      place: EBrowserPlace.Sandbox,
      macAway: true,
      notice: SANDBOX_FALLBACK_NOTICE,
    })
    expect(SANDBOX_FALLBACK_NOTICE).not.toContain('\n')
    expect(mac.runs).toHaveLength(1)
    expect(sandbox.runs).toHaveLength(1)
  })

  it('never runs in the second place once the Mac was sent the action', async () => {
    const unsure = new FakeMac({ ok: false, message: 'did not answer in time' })

    const { result, sandbox } = await ran({ input: PUBLIC, mac: unsure })

    expect(result).toEqual({
      ok: false,
      message: 'did not answer in time',
      place: EBrowserPlace.Mac,
    })
    expect(sandbox.runs).toHaveLength(0)
  })

  it('opens a local address in the sandbox without asking the Mac or adding a note', async () => {
    const { result, mac } = await ran({ input: LOCAL })

    expect(result).toEqual({ ok: true, message: 'Sandbox did it', place: EBrowserPlace.Sandbox })
    expect(mac.runs).toHaveLength(0)
  })

  it('fails as before when the model asked for the Mac and it is away', async () => {
    const { result, mac, sandbox } = await ran({
      input: { ...PUBLIC, place: 'mac' },
      mac: new FakeMac(AWAY),
    })

    expect(result).toEqual({ ok: false, message: 'not connected', place: EBrowserPlace.Mac })
    expect(mac.runs[0]?.reachWithinMs).toBeUndefined()
    expect(sandbox.runs).toHaveLength(0)
  })
})

describe('an action on a tab', () => {
  it('runs where the tab lives and nowhere else', async () => {
    const sandboxed = await ran({ input: SANDBOX_CLICK })
    expect(sandboxed.mac.runs).toHaveLength(0)
    expect(sandboxed.result.place).toBe(EBrowserPlace.Sandbox)

    const onMac = await ran({ input: MAC_CLICK, mac: new FakeMac(AWAY) })
    expect(onMac.sandbox.runs).toHaveLength(0)
    expect(onMac.mac.runs[0]?.reachWithinMs).toBeUndefined()
    expect(onMac.result).toEqual({ ok: false, message: 'not connected', place: EBrowserPlace.Mac })
  })
})

describe('the tab list', () => {
  const listOf = async (mac: BrowserRunResult, sandbox: BrowserRunResult) =>
    (
      await ran({
        input: { action: 'tabs' },
        mac: new FakeMac(mac),
        sandbox: new FakeSandbox(sandbox),
      })
    ).result

  it('names the place of each tab', async () => {
    const result = await listOf(
      { ok: true, message: 'Open tabs: tab-1 example.com' },
      { ok: true, message: 'Open tabs: sbx-a1b2c3 localhost' },
    )

    expect(result).toEqual({
      ok: true,
      message:
        'On the Mac: Open tabs: tab-1 example.com\nIn the sandbox: Open tabs: sbx-a1b2c3 localhost',
    })
  })

  it('leaves the sandbox out when it holds no tab', async () => {
    const result = await listOf(
      { ok: true, message: 'Open tabs: tab-1 example.com' },
      { ok: true, message: '' },
    )

    expect(result.message).toBe('On the Mac: Open tabs: tab-1 example.com')
  })

  it('still lists the sandbox and says the Mac is away, without waiting the full time', async () => {
    const mac = new FakeMac(AWAY)
    const { result } = await ran({
      input: { action: 'tabs' },
      mac,
      sandbox: new FakeSandbox({ ok: true, message: '' }),
    })

    expect(result).toEqual({
      ok: true,
      message:
        'On the Mac: the Mac is not available, so its tabs are not listed.\nIn the sandbox: no tab is open.',
    })
    expect(mac.runs[0]?.reachWithinMs).toBe(MAC_FALLBACK_REACH_MS)
  })

  it('fails only when neither place can be read', async () => {
    const result = await listOf(AWAY, { ok: false, message: 'The sandbox browser: broke' })

    expect(result.ok).toBe(false)
    expect(result.message).toContain('In the sandbox: The sandbox browser: broke')
  })
})

describe('a session whose daemon has no sandbox browser', () => {
  const old = (): FakeSandbox => new FakeSandbox(undefined, false)

  it.each([PUBLIC, LOCAL, { action: 'tabs' }, MAC_CLICK])(
    'uses the Mac as before for %o',
    async (input) => {
      const { result, mac, sandbox } = await ran({ input, sandbox: old() })

      expect(result).toMatchObject({ ok: true, message: 'Mac did it' })
      expect(mac.runs).toHaveLength(1)
      expect(sandbox.runs).toHaveLength(0)
    },
  )

  it.each([PUBLIC, { action: 'tabs' }])(
    'gives a Mac that is slow to answer the full wait again for %o',
    async (input) => {
      const runs: BrowserRunArgs[] = []
      const mac: BrowserActor = {
        run: async (args) => {
          runs.push(args)
          return args.reachWithinMs === undefined ? { ok: true, message: 'Mac did it' } : AWAY
        },
      }

      const result = await placedBrowserOf({ mac, sandbox: old() }).run({
        ...runArgs(),
        input: parsed(input),
      })

      expect(result).toEqual({ ok: true, message: 'Mac did it' })
      expect(runs.map((run) => run.reachWithinMs)).toEqual([MAC_FALLBACK_REACH_MS, undefined])
    },
  )

  it.each([{ ...PUBLIC, place: 'sandbox' }, SANDBOX_CLICK])(
    'says so for %o, and runs nothing',
    async (input) => {
      const { result, mac, sandbox } = await ran({ input, sandbox: old() })

      expect(result).toEqual({
        ok: false,
        message: SANDBOX_UNAVAILABLE_MESSAGE,
        place: EBrowserPlace.Sandbox,
      })
      expect(mac.runs).toHaveLength(0)
      expect(sandbox.runs).toHaveLength(0)
    },
  )
})
