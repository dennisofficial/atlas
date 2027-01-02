import { describe, expect, it } from 'bun:test'
import {
  ECallFailure,
  ECallStatus,
  EDaemonCapability,
  type CallResult,
} from '@dltech/atlas-protocol'
import { browserInputSchema } from '@dltech/atlas-protocol/mac-link'

import { BROWSER_INTERRUPTED_MESSAGE } from '../mac-browser-control'
import {
  SANDBOX_TIMEOUT_MESSAGE,
  SANDBOX_UNFINISHED_MESSAGE,
  sandboxBrowserOf,
  type SandboxLink,
} from '../sandbox-browser-actor'
import { runArgs } from './mac-browser-control.fixture'

const DONE: CallResult = {
  status: ECallStatus.Ok,
  op: 'browser.act',
  value: { ok: true, message: 'Clicked e1', tabId: 'sbx-a1b2c3', host: 'localhost' },
}

const failed = (message: string): CallResult => ({
  status: ECallStatus.Failed,
  op: 'browser.act',
  error: { code: ECallFailure.Interrupted, message },
})

type Invoked = Parameters<SandboxLink['invoke']>[0]

const linkOf = (args: {
  capabilities?: readonly string[]
  ready?: () => Promise<{ bootId: string; version: string }>
  answer?: (call: Invoked) => Promise<CallResult>
}) => {
  const invoked: Invoked[] = []
  const acked: string[] = []
  const link: SandboxLink = {
    ready: args.ready ?? (async () => ({ bootId: 'boot', version: '1' })),
    daemonCapabilities: () => args.capabilities ?? [EDaemonCapability.BrowserAct],
    invoke: async (call) => {
      invoked.push(call)
      return args.answer === undefined ? DONE : args.answer(call)
    },
    ack: async ({ key }) => {
      acked.push(key)
    },
  }
  return { link, invoked, acked }
}

const INPUT = browserInputSchema.parse({ action: 'click', tabId: 'sbx-a1b2c3', ref: 'e1' })

const signal = (): AbortSignal => new AbortController().signal

const untilCancelled = (call: Invoked): Promise<CallResult> =>
  new Promise((resolve) => {
    call.signal?.addEventListener('abort', () => resolve(failed('cancelled')), { once: true })
  })

describe('the sandbox browser of a session', () => {
  it('runs one call on the daemon and then lets it forget the call', async () => {
    const { link, invoked, acked } = linkOf({})
    let started = 0
    const files = [{ name: 'a.txt', mimeType: 'text/plain', base64: 'YQ==' }]

    const result = await sandboxBrowserOf({ calls: link, sessionId: 'session-1' }).run({
      ...runArgs(),
      input: INPUT,
      files,
      onSandboxStarted: () => (started += 1),
    })

    expect(result).toEqual({
      ok: true,
      message: 'Clicked e1',
      tabId: 'sbx-a1b2c3',
      host: 'localhost',
    })
    expect(invoked).toHaveLength(1)
    expect(invoked[0]?.op).toEqual({
      op: 'browser.act',
      sessionId: 'session-1',
      input: INPUT,
      files,
    })
    expect(invoked[0]?.callerAcks).toBe(true)
    expect(acked).toEqual([invoked[0]!.key])
    expect(started).toBe(1)
  })

  it('says it started nothing for a listing of tabs, which asks both places', async () => {
    const { link } = linkOf({})
    let started = 0

    await sandboxBrowserOf({ calls: link, sessionId: 'session-1' }).run({
      ...runArgs(),
      input: browserInputSchema.parse({ action: 'tabs' }),
      onSandboxStarted: () => (started += 1),
    })

    expect(started).toBe(0)
  })

  it('gives every action its own key, so two calls are never taken for one', async () => {
    const { link, invoked } = linkOf({})
    const actor = sandboxBrowserOf({ calls: link, sessionId: 'session-1' })

    await actor.run({ ...runArgs(), input: INPUT })
    await actor.run({ ...runArgs(), input: INPUT })

    expect(new Set(invoked.map((call) => call.key)).size).toBe(2)
  })

  it('is there only when the daemon can run actions', async () => {
    const available = (args: Parameters<typeof linkOf>[0]): Promise<boolean> =>
      sandboxBrowserOf({ calls: linkOf(args).link, sessionId: 's' }).isAvailable({
        signal: signal(),
      })

    expect(await available({})).toBe(true)
    expect(await available({ capabilities: [EDaemonCapability.Browser] })).toBe(false)
    expect(
      await available({
        ready: async () => {
          throw new Error('the pod never answered')
        },
      }),
    ).toBe(false)
  })

  it('stops waiting for the daemon when the call is cancelled', async () => {
    const controller = new AbortController()
    const { link } = linkOf({ ready: () => new Promise(() => undefined) })

    const available = sandboxBrowserOf({ calls: link, sessionId: 's' }).isAvailable({
      signal: controller.signal,
    })
    controller.abort()

    expect(await available).toBe(false)
  })

  it('sends a cancel to the daemon and says the outcome is unknown', async () => {
    const controller = new AbortController()
    const { link, invoked } = linkOf({ answer: untilCancelled })

    const pending = sandboxBrowserOf({ calls: link, sessionId: 's' }).run({
      ...runArgs(),
      input: INPUT,
      signal: controller.signal,
    })
    controller.abort()

    expect(await pending).toEqual({ ok: false, message: BROWSER_INTERRUPTED_MESSAGE })
    expect(invoked[0]?.signal?.aborted).toBe(true)
  })

  it('runs nothing for a call that was cancelled before it started', async () => {
    const controller = new AbortController()
    controller.abort()
    const { link, invoked } = linkOf({})

    await sandboxBrowserOf({ calls: link, sessionId: 's' }).run({
      ...runArgs(),
      input: INPUT,
      signal: controller.signal,
    })

    expect(invoked).toHaveLength(0)
  })

  it('cancels an action that outlives its time limit', async () => {
    const { link } = linkOf({ answer: untilCancelled })

    const result = await sandboxBrowserOf({ calls: link, sessionId: 's', timeoutMs: 5 }).run({
      ...runArgs(),
      input: INPUT,
    })

    expect(result).toEqual({ ok: false, message: SANDBOX_TIMEOUT_MESSAGE })
  })

  it('reports a call the daemon could not finish, and does not send it again', async () => {
    const { link, invoked } = linkOf({ answer: async () => failed('the daemon restarted') })

    const result = await sandboxBrowserOf({ calls: link, sessionId: 's' }).run({
      ...runArgs(),
      input: INPUT,
    })

    expect(result).toEqual({
      ok: false,
      message: `${SANDBOX_UNFINISHED_MESSAGE}: the daemon restarted`,
    })
    expect(invoked).toHaveLength(1)
  })
})
