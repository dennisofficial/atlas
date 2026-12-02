import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act, useEffect } from 'react'

import type { PaneCommand } from '@/features/threads/panel/preview/desktop/pane-command'

import { FIND_NO_MATCHES, FIND_SEARCHING, FIND_EMPTY_PROMPT, findStatusOf } from '../browser-find'
import { useBrowserFind, type BrowserFind } from '../use-browser-find'

const listeners = new Set<(event: unknown) => void>()

let hold = false
let release: (() => void) | undefined
const log: string[] = []

const bridge = {
  onPaneEvent: (listener: (event: unknown) => void) => listeners.add(listener),
  offPaneEvent: (listener: (event: unknown) => void) => listeners.delete(listener),
  focusHost: async () => {
    log.push('focusHost')
    if (!hold) return true
    await new Promise<void>((done) => {
      release = done
    })
    return true
  },
}

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

const emit = (event: unknown) =>
  act(async () => {
    for (const listener of [...listeners]) listener(event)
  })

const result = (args: { id?: string; text: string; matches: number; ordinal?: number }) => ({
  kind: 'find-result',
  id: args.id ?? 'pane:s1:tab-1',
  text: args.text,
  activeMatchOrdinal: args.ordinal ?? 1,
  matches: args.matches,
  finalUpdate: true,
})

let sent: PaneCommand[] = []
let routed: { paneId: string; command: PaneCommand }[] = []
let live: BrowserFind | undefined
let status = ''

const sentBy = (paneId: string): PaneCommand[] =>
  routed.filter((entry) => entry.paneId === paneId).map((entry) => entry.command)

function Probe(props: { paneId: string; enabled: boolean }) {
  const find = useBrowserFind({
    paneId: props.paneId,
    enabled: props.enabled,
    run: async (command) => {
      sent.push(command)
      routed.push({ paneId: props.paneId, command })
      return true
    },
  })
  live = find
  status = findStatusOf({ query: find.query, result: find.result })
  const open = find.open
  useEffect(() => {
    if (open) log.push('open')
  }, [open])
  return null
}

async function mount(args: { enabled?: boolean; paneId?: string } = {}) {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = (next: { paneId: string; enabled: boolean }) =>
    act(async () => root.render(<Probe {...next} />))
  await render({ paneId: args.paneId ?? 'pane:s1:tab-1', enabled: args.enabled ?? true })
  await settle()
  return { root, render }
}

const call = (run: (find: BrowserFind) => void) =>
  act(async () => {
    if (live === undefined) throw new Error('no find')
    run(live)
  })

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Reflect.set(window, 'atlasDesktop', bridge)
})

beforeEach(() => {
  sent = []
  routed = []
  live = undefined
  status = ''
  hold = false
  release = undefined
  log.length = 0
  listeners.clear()
})

afterAll(async () => {
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('find in page', () => {
  it('asks the pane for an empty search and resets its count', async () => {
    const { root } = await mount()
    await call((find) => find.changeQuery('atlas'))
    expect(sent).toEqual([{ kind: 'find', text: 'atlas', forward: true, next: false }])
    expect(status).toBe(FIND_SEARCHING)

    await emit(result({ text: 'atlas', matches: 3, ordinal: 2 }))
    expect(status).toBe('2 of 3')

    await call((find) => find.changeQuery(''))
    expect(sent.at(-1)).toEqual({ kind: 'stopFind' })
    expect(status).toBe(FIND_EMPTY_PROMPT)
    await act(async () => root.unmount())
  })

  it('ignores a result for another pane or another query', async () => {
    const { root } = await mount()
    await call((find) => find.changeQuery('atlas'))
    await emit(result({ text: 'atlas', matches: 2, id: 'pane:s1:tab-2' }))
    expect(status).toBe(FIND_SEARCHING)
    await emit(result({ text: 'other', matches: 2 }))
    expect(status).toBe(FIND_SEARCHING)
    await emit(result({ text: 'atlas', matches: 0, ordinal: 0 }))
    expect(status).toBe(FIND_NO_MATCHES)
    await act(async () => root.unmount())
  })

  it('steps to the next and previous match with the current query', async () => {
    const { root } = await mount()
    await call((find) => find.changeQuery('atlas'))
    await call((find) => find.next(true))
    expect(sent.at(-1)).toEqual({ kind: 'find', text: 'atlas', forward: true, next: true })
    await call((find) => find.next(false))
    expect(sent.at(-1)).toEqual({ kind: 'find', text: 'atlas', forward: false, next: true })
    await act(async () => root.unmount())
  })

  it('opens the bar from a plain find intent and closes it back to the page', async () => {
    const { root } = await mount()
    await call((find) => find.intent({ forward: true, next: false }))
    expect(live?.open).toBe(true)
    expect(live?.focusNonce).toBe(1)

    await call((find) => find.changeQuery('atlas'))
    sent = []
    await call((find) => find.closeFind())
    expect(sent).toEqual([{ kind: 'stopFind' }, { kind: 'focus' }])
    expect(live?.open).toBe(false)
    expect(live?.query).toBe('')
    await act(async () => root.unmount())
  })

  it('does not open where there is no page to search', async () => {
    const { root } = await mount({ enabled: false })
    await call((find) => find.intent({ forward: true, next: false }))
    expect(live?.open).toBe(false)
    expect(sent).toEqual([])
    expect(log).toEqual([])
    await act(async () => root.unmount())
  })

  it('stops the old search when the bar unmounts', async () => {
    const { root } = await mount()
    await call((find) => find.changeQuery('atlas'))
    sent = []
    await act(async () => root.unmount())
    expect(sent).toEqual([{ kind: 'stopFind' }])
  })

  it('takes the desktop host before it opens the bar', async () => {
    const { root } = await mount()
    await call((find) => find.intent({ forward: true, next: false }))
    expect(log).toEqual(['focusHost', 'open'])
    expect(live?.open).toBe(true)
    expect(live?.focusNonce).toBe(1)
    await act(async () => root.unmount())
  })

  it('opens from an empty next intent after the host takes focus', async () => {
    const { root } = await mount()
    await call((find) => find.intent({ forward: false, next: true }))
    expect(log).toEqual(['focusHost', 'open'])
    expect(live?.open).toBe(true)
    expect(sent).toEqual([])
    await act(async () => root.unmount())
  })

  it('steps an existing search without taking host focus', async () => {
    const { root } = await mount()
    await call((find) => find.changeQuery('atlas'))
    sent = []
    routed = []
    await call((find) => find.intent({ forward: true, next: true }))
    expect(log).toEqual([])
    expect(sent).toEqual([{ kind: 'find', text: 'atlas', forward: true, next: true }])
    await act(async () => root.unmount())
  })

  it('does not open the bar for a pane that is gone before the host takes focus', async () => {
    hold = true
    const { root, render } = await mount()
    await call((find) => find.intent({ forward: true, next: false }))
    expect(live?.open).toBe(false)

    await render({ paneId: 'pane:s1:tab-2', enabled: true })
    await act(async () => {
      release?.()
      await new Promise<void>((done) => setTimeout(done, 0))
    })
    expect(live?.open).toBe(false)
    expect(sentBy('pane:s1:tab-2')).toEqual([])
    await act(async () => root.unmount())
  })

  it('moves the search to the new pane and stops the old one', async () => {
    const { root, render } = await mount()
    await call((find) => find.intent({ forward: true, next: false }))
    await call((find) => find.changeQuery('atlas'))
    await emit(result({ text: 'atlas', matches: 3, ordinal: 2 }))
    expect(status).toBe('2 of 3')

    await render({ paneId: 'pane:s1:tab-2', enabled: true })
    expect(live?.open).toBe(false)
    expect(live?.query).toBe('')
    expect(status).toBe(FIND_EMPTY_PROMPT)
    expect(sentBy('pane:s1:tab-1')).toEqual([
      { kind: 'find', text: 'atlas', forward: true, next: false },
      { kind: 'stopFind' },
    ])
    expect(sentBy('pane:s1:tab-2')).toEqual([])

    await emit(result({ text: 'atlas', matches: 3, ordinal: 2 }))
    expect(status).toBe(FIND_EMPTY_PROMPT)

    await act(async () => root.unmount())
    expect(sentBy('pane:s1:tab-2')).toEqual([])
  })

  it('closes the search when the pane stops being searchable', async () => {
    const { root, render } = await mount()
    await call((find) => find.intent({ forward: true, next: false }))
    await call((find) => find.changeQuery('atlas'))
    await emit(result({ text: 'atlas', matches: 5 }))
    expect(status).toBe('1 of 5')

    await render({ paneId: 'pane:s1:tab-1', enabled: false })
    expect(live?.open).toBe(false)
    expect(status).toBe(FIND_EMPTY_PROMPT)
    expect(sent.at(-1)).toEqual({ kind: 'stopFind' })
    await act(async () => root.unmount())
  })
})
