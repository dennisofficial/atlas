import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import { claimPaneOverlay, clearPaneOverlay, resetPaneOverlay } from '../pane-overlay'

type SentCommand = { id?: string; kind: string; open?: boolean }

const originalFetch = globalThis.fetch
const sent: SentCommand[] = []

const settle = () => new Promise<void>((done) => setTimeout(done, 0))

const overlays = () => sent.filter((command) => command.kind === 'overlay')

const recordingFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
  sent.push(JSON.parse(String(init?.body)) as SentCommand)
  return new Response(JSON.stringify({ ok: true }), { status: 200 })
}) as typeof fetch

beforeAll(() => {
  registerDom()
})

beforeEach(() => {
  sent.length = 0
  resetPaneOverlay()
  globalThis.fetch = recordingFetch
  Reflect.set(window, 'atlasDesktop', { onPaneEvent: () => undefined })
})

afterAll(async () => {
  globalThis.fetch = originalFetch
  await unregisterDom()
})

describe('the pane overlay claims', () => {
  it('opens once for two panes that both need the overlay', async () => {
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: true })
    claimPaneOverlay({ id: 'pane:claim-b:tab-1', source: 'fault', open: true })
    await settle()
    expect(overlays()).toEqual([{ kind: 'overlay', open: true, id: 'pane:claim-a:tab-1' }])
  })

  it('stays open when one of the two panes releases its claim', async () => {
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: true })
    claimPaneOverlay({ id: 'pane:claim-b:tab-1', source: 'fault', open: true })
    claimPaneOverlay({ id: 'pane:claim-b:tab-1', source: 'fault', open: false })
    await settle()
    expect(overlays()).toEqual([{ kind: 'overlay', open: true, id: 'pane:claim-a:tab-1' }])
  })

  it('closes once the last pane releases its claim', async () => {
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: true })
    claimPaneOverlay({ id: 'pane:claim-b:tab-1', source: 'fault', open: true })
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: false })
    claimPaneOverlay({ id: 'pane:claim-b:tab-1', source: 'fault', open: false })
    await settle()
    expect(overlays()).toEqual([
      { kind: 'overlay', open: true, id: 'pane:claim-a:tab-1' },
      { kind: 'overlay', open: false, id: 'pane:claim-b:tab-1' },
    ])
  })

  it('keeps the overlay open while one source on the same pane still needs it', async () => {
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: true })
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'root-overlay', open: true })
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: false })
    await settle()
    expect(overlays()).toEqual([{ kind: 'overlay', open: true, id: 'pane:claim-a:tab-1' }])
  })

  it('closes the overlay a closed pane left behind', async () => {
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: true })
    clearPaneOverlay('pane:claim-a:tab-1')
    await settle()
    expect(overlays().at(-1)).toEqual({
      kind: 'overlay',
      open: false,
      id: 'pane:claim-a:tab-1',
    })
  })

  it('restores the latest floating regions after a blocking claim releases', async () => {
    const id = 'pane:claim-a:tab-1'
    const toast = { id, source: 'root-overlay', open: true }
    const regions = [{ x: 10, y: 20, width: 50, height: 40 }]
    await claimPaneOverlay({ ...toast, regions: [] })
    await claimPaneOverlay({ id, source: 'fault', open: true })
    await claimPaneOverlay({ ...toast, regions })
    await claimPaneOverlay({ id, source: 'fault', open: false })
    await claimPaneOverlay({ ...toast, regions })
    await clearPaneOverlay(id)
    expect(overlays()).toEqual([
      { kind: 'overlay', id, open: true, regions: [] },
      { kind: 'overlay', id, open: true },
      { kind: 'overlay', id, open: true, regions },
      { kind: 'overlay', id, open: false },
    ])
  })

  it('says nothing when a release names a claim it never held', async () => {
    claimPaneOverlay({ id: 'pane:claim-a:tab-1', source: 'fault', open: false })
    await settle()
    expect(overlays()).toEqual([])
  })

  it('sends a command again after the shell refused it', async () => {
    const id = 'pane:claim-refused:tab-1'
    let refusing = true
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)) as SentCommand)
      return refusing
        ? new Response(JSON.stringify({ ok: false }), { status: 500 })
        : new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch
    try {
      await claimPaneOverlay({ id, source: 'fault', open: true })
      refusing = false
      await claimPaneOverlay({ id, source: 'fault', open: true })
      expect(overlays()).toEqual([
        { kind: 'overlay', open: true, id },
        { kind: 'overlay', open: true, id },
      ])
    } finally {
      globalThis.fetch = recordingFetch
    }
  })

  it('falls back to the legacy obscured command when the shell reports no native events', async () => {
    Reflect.deleteProperty(window, 'atlasDesktop')
    claimPaneOverlay({ id: 'pane:claim-legacy:tab-1', source: 'root-overlay', open: true })
    claimPaneOverlay({ id: 'pane:claim-legacy:tab-1', source: 'root-overlay', open: false })
    await settle()
    expect(sent).toEqual([
      { kind: 'setObscured', obscured: true, id: 'pane:claim-legacy:tab-1' },
      { kind: 'setObscured', obscured: false, id: 'pane:claim-legacy:tab-1' },
    ])
  })
})
