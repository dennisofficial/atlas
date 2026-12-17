import { describe, expect, it } from 'bun:test'

import {
  EBrowserActivityKind,
  browserActivitySupported,
  browserControlSupported,
  parseBrowserActivity,
  queryBrowserControl,
  setBrowserControl,
  watchBrowserActivity,
} from '../browser-activity'

const activity = {
  id: 'pane:s1:tab-1',
  kind: EBrowserActivityKind.Click,
  x: 120,
  y: 40,
  human: false,
  callId: 'call-1',
}

const hostOf = (bridge: object): object => ({ atlasDesktop: bridge })

describe('browser activity from the Mac bridge', () => {
  it('accepts a bridge payload with a tab and coordinates', () => {
    expect(parseBrowserActivity(activity)).toEqual(activity)
  })

  it('keeps pointer coordinates optional', () => {
    const start = { id: 'pane:s1:tab-1', kind: 'start', human: false }
    expect(parseBrowserActivity(start)).toEqual(start)
  })

  it('rejects an event the overlay cannot place', () => {
    expect(parseBrowserActivity({ ...activity, id: '' })).toBeNull()
    expect(parseBrowserActivity({ ...activity, human: 'no' })).toBeNull()
    expect(parseBrowserActivity({ ...activity, x: Number.NaN })).toBeNull()
    expect(parseBrowserActivity({ ...activity, kind: 'paint' })).toBeNull()
  })

  it('reports which bridge calls exist', () => {
    const bridge = { onBrowserActivity: () => undefined, browserControl: async () => null }
    expect(browserActivitySupported(hostOf(bridge))).toBe(true)
    expect(browserControlSupported(hostOf(bridge))).toBe(true)
    expect(browserActivitySupported(hostOf({}))).toBe(false)
    expect(browserControlSupported(hostOf({}))).toBe(false)
  })

  it('subscribes and unsubscribes one listener', () => {
    const listeners = new Set<(raw: unknown) => void>()
    const bridge = {
      onBrowserActivity: (listener: (raw: unknown) => void) => listeners.add(listener),
      offBrowserActivity: (listener: (raw: unknown) => void) => listeners.delete(listener),
    }
    const seen: string[] = []
    const stop = watchBrowserActivity({
      host: hostOf(bridge),
      onActivity: (event) => seen.push(event.kind),
    })
    for (const listener of listeners) listener(activity)
    for (const listener of listeners) listener({ ...activity, kind: 'nope' })
    stop()
    expect(seen).toEqual([EBrowserActivityKind.Click])
    expect(listeners.size).toBe(0)
  })

  it('queries and sets local takeover through the bridge', async () => {
    const requests: Array<{ id: string; human?: boolean }> = []
    const bridge = {
      browserControl: async (request: { id: string; human?: boolean }) => {
        requests.push(request)
        return { human: request.human ?? false }
      },
    }
    expect(await queryBrowserControl({ host: hostOf(bridge), id: 'pane:s1:tab-1' })).toBe(false)
    expect(
      await setBrowserControl({ host: hostOf(bridge), id: 'pane:s1:tab-1', human: true }),
    ).toBe(true)
    expect(requests).toEqual([{ id: 'pane:s1:tab-1' }, { id: 'pane:s1:tab-1', human: true }])
  })

  it('treats a missing or broken control bridge as unavailable', async () => {
    expect(await queryBrowserControl({ host: hostOf({}), id: 'pane:s1:tab-1' })).toBeNull()
    expect(
      await setBrowserControl({
        host: hostOf({ browserControl: async () => ({ human: 'yes' }) }),
        id: 'pane:s1:tab-1',
        human: true,
      }),
    ).toBeNull()
    expect(
      await setBrowserControl({
        host: hostOf({
          browserControl: async () => {
            throw new Error('link closed')
          },
        }),
        id: 'pane:s1:tab-1',
        human: true,
      }),
    ).toBeNull()
  })
})
