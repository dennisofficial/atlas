import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { ETranscriptKind, type TranscriptRow } from '../data/transcript-items'
import { mountWith } from './transcript-mount'
import { installVirtuaViewport } from './virtua-viewport'

let restoreViewport = () => {}

const offlineFetch = (): Promise<Response> => Promise.resolve(new Response(null, { status: 503 }))

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = Object.assign(offlineFetch, { preconnect: () => undefined })
  restoreViewport = installVirtuaViewport()
})

afterAll(async () => {
  restoreViewport()
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const waitRow = (): Element | null =>
  document.body.querySelector('[data-chat-item-id="background-wait"]')

const waitLine = (): string | null => waitRow()?.textContent ?? null

const elapsedText = (): string | null =>
  waitRow()?.querySelector('[data-slot="trace-description"]')?.textContent ?? null

describe('what a settled session left running', () => {
  it('counts the agents and shells a turn left running', async () => {
    await mountWith({ rewind: null, background: { subagents: 2, shells: 1 } })

    expect(waitLine()).toContain('Waiting for 2 background agents and 1 shell to finish')
  })

  it('says nothing when the turn is still working', async () => {
    await mountWith({ rewind: null, working: true, background: { subagents: 1, shells: 0 } })

    expect(waitLine()).toBeNull()
  })

  it('says nothing when nothing is left running', async () => {
    await mountWith({ rewind: null, background: { subagents: 0, shells: 0 } })

    expect(waitLine()).toBeNull()
  })

  /**
   * The regression this guards: the reading was pinned to the moment the row mounted, so a thread
   * opened ten minutes after its turn settled said nought seconds and counted up from there.
   */
  it('counts the wait from the instant the turn settled, not from this mount', async () => {
    await mountWith({
      rewind: null,
      rows: settledNinetySecondsAgo(),
      background: { subagents: 0, shells: 1 },
    })

    expect(waitLine()).toContain('1 shell to finish')

    expect(elapsedText()).toMatch(/^1m (3\d|4\d)s$/)
  })

  it('reads as a running tool line, so the wait shimmers with the tools above it', async () => {
    await mountWith({ rewind: null, background: { subagents: 0, shells: 1 } })

    const line = waitRow()?.querySelector('[data-slot="trace-line"]')
    expect(line?.getAttribute('data-status')).toBe('running')
    expect(line?.querySelector('[data-slot="trace-title"]')?.textContent).toBe(
      'Waiting for 1 shell to finish',
    )
  })
})

const settledNinetySecondsAgo = (): TranscriptRow[] => {
  const settledAt = new Date(Date.now() - 90_500).toISOString()
  return [
    { kind: ETranscriptKind.User, id: 'evt_asked', text: 'go', at: settledAt },
    {
      kind: ETranscriptKind.Agent,
      id: 'evt_answered',
      text: 'done',
      streaming: false,
      at: settledAt,
    },
  ]
}
