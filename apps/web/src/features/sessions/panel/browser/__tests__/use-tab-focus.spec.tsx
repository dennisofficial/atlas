import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, useRef } from 'react'

import type { PaneStateRecord } from '@/features/threads/panel/preview/desktop/pane-state'

import { useTabFocus } from '../use-tab-focus'

const record = (url: string): PaneStateRecord => ({
  url,
  title: '',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  history: { entries: [url], index: 0 },
  error: null,
  crashed: false,
})

let request: (id: string | undefined) => void = () => undefined
let commands: string[] = []

function Probe(props: { activeId: string; states: ReadonlyMap<string, PaneStateRecord> }) {
  const root = useRef<HTMLDivElement | null>(null)
  request = useTabFocus({
    rootRef: root,
    enabled: true,
    activeId: props.activeId,
    stateOf: (id) => props.states.get(id),
    run: async (command) => {
      commands.push(command.kind)
      return true
    },
  })
  return (
    <>
      <div ref={root}>
        <input aria-label="address" />
      </div>
      <textarea aria-label="composer" />
    </>
  )
}

const mount = async () => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = (states: ReadonlyMap<string, PaneStateRecord>) =>
    act(async () => root.render(<Probe activeId="blank" states={states} />))
  await render(new Map())
  const input = (selector: string, type: string) =>
    act(async () => {
      host.querySelector(selector)?.dispatchEvent(new Event(type, { bubbles: true }))
    })
  return { root, render, input }
}

const loaded = new Map([['blank', record('https://example.com/')]])

beforeAll(() => {
  registerDom()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})

afterEach(() => {
  commands = []
  document.body.replaceChildren()
})

afterAll(async () => {
  await unregisterDom()
})

describe('focusing the page the operator chose', () => {
  it('waits for the page, then focuses it once', async () => {
    const { root, render } = await mount()
    await act(async () => request('blank'))
    expect(commands).toEqual([])
    await render(loaded)
    await render(new Map(loaded))
    expect(commands).toEqual(['focus'])
    await act(async () => root.unmount())
  })

  it('never focuses a page nobody asked for', async () => {
    const { root, render } = await mount()
    await render(loaded)
    expect(commands).toEqual([])
    await act(async () => root.unmount())
  })

  it.each(['pointerdown', 'keydown'])(
    'gives up once a %s lands in the composer, so a later agent load takes no focus',
    async (type) => {
      const { root, render, input } = await mount()
      await act(async () => request('blank'))
      await input('textarea', type)
      await render(loaded)
      expect(commands).toEqual([])
      await act(async () => root.unmount())
    },
  )

  it('keeps waiting while the operator types in the address bar', async () => {
    const { root, render, input } = await mount()
    await act(async () => request('blank'))
    await input('input', 'keydown')
    await render(loaded)
    expect(commands).toEqual(['focus'])
    await act(async () => root.unmount())
  })
})
