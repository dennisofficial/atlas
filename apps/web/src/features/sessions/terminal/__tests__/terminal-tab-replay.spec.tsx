import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { type Ref, useEffect, useImperativeHandle, useRef } from 'react'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { TerminalReadOutput, TerminalRow } from '@dltech/atlas-protocol'

import { paneValueFixture } from '../../panel/__tests__/fixture'
import { SessionPaneProvider, type SessionPaneValue } from '../../panel/pane-value'
import type { TerminalTransportOf } from '../terminal-api'
import type { PendingFrame } from '../terminal-connection'
import { forgetTerminalStore, terminalStoreOf } from '../terminals-store'
import type { TerminalTransport } from '../terminal-transport'

type ScreenHandle = {
  write: (data: string | Uint8Array) => void
  clear: () => void
  focus: () => void
}

let written = ''
let gate = Promise.withResolvers<void>()

function FakeScreen(props: { ref?: Ref<ScreenHandle>; label?: string; onReady?: () => void }) {
  const ready = useRef(props.onReady)
  ready.current = props.onReady
  useImperativeHandle(
    props.ref,
    () => ({
      write: (data) => {
        written += typeof data === 'string' ? data : new TextDecoder().decode(data)
      },
      clear: () => {
        written = ''
      },
      focus: () => undefined,
    }),
    [],
  )
  useEffect(() => {
    let live = true
    void gate.promise.then(() => {
      if (live) ready.current?.()
    })
    return () => {
      live = false
    }
  }, [])
  return <div data-fake-screen={props.label} />
}

mock.module('@dltech/atlas-ui/ai/terminal-screen', () => ({ TerminalScreen: FakeScreen }))

const tabModule = await import('../terminal-tab')

const row = (): TerminalRow => ({
  terminalId: 't1',
  ordinal: 1,
  name: 'Terminal 1',
  state: 'open',
  exitCode: null,
  signal: null,
  endedReason: null,
  createdAt: 1,
  endedAt: null,
})

const base64Of = (text: string): string => btoa(text)

function fakeTransportOf(read: TerminalReadOutput) {
  let onOutput: ((frame: PendingFrame) => void) | undefined
  const transportOf: TerminalTransportOf = (args) => {
    onOutput = args.onOutput
    const transport: TerminalTransport = {
      list: async () => [row()],
      open: async () => ({ state: 'open', terminalId: 't9', pid: 1 }),
      write: () => undefined,
      resize: () => undefined,
      close: async () => undefined,
      rename: async () => undefined,
      read: async () => read,
      reconnect: () => undefined,
      dispose: () => undefined,
    }
    return transport
  }
  return { transportOf, emit: (frame: PendingFrame) => onOutput?.(frame) }
}

const valueOf = (): SessionPaneValue =>
  paneValueFixture({
    status: {
      state: 'idle',
      lease: { epoch: 1, holderHostId: 7, live: true },
      sandbox: { status: 'running', at: '2026-01-01T00:00:00.000Z' },
    },
  } as never)

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const roots = new Set<Root>()

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

beforeEach(() => {
  written = ''
  gate = Promise.withResolvers<void>()
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  forgetTerminalStore('ses-1')
})

async function mount(transportOf: TerminalTransportOf) {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  roots.add(root)
  await act(async () => {
    root.render(
      <SessionPaneProvider value={valueOf()}>
        <tabModule.TerminalTab transportOf={transportOf} />
      </SessionPaneProvider>,
    )
  })
  await flush()
}

describe('terminal output replay', () => {
  it('writes the replay once when live output arrives before the screen is ready', async () => {
    const fake = fakeTransportOf({
      offset: 0,
      data: base64Of('hello'),
      totalBytes: 5,
      exited: null,
    })
    await mount(fake.transportOf)

    await act(async () => {
      fake.emit({ terminalId: 't1', offset: 0, data: new TextEncoder().encode('hello') })
    })
    expect(written).toBe('')

    gate.resolve()
    await flush()

    expect(written).toBe('hello')
    expect(terminalStoreOf('ses-1').cursors.get('t1')).toBe(5)
  })

  it('trims live output the replay already covered', async () => {
    const fake = fakeTransportOf({
      offset: 0,
      data: base64Of('hello'),
      totalBytes: 5,
      exited: null,
    })
    await mount(fake.transportOf)

    await act(async () => {
      fake.emit({ terminalId: 't1', offset: 3, data: new TextEncoder().encode('lo!!!') })
    })

    gate.resolve()
    await flush()

    expect(written).toBe('hello!!!')
    expect(terminalStoreOf('ses-1').cursors.get('t1')).toBe(8)
  })

  it('writes live output straight through once the replay is done', async () => {
    const fake = fakeTransportOf({ offset: 0, data: '', totalBytes: 0, exited: null })
    await mount(fake.transportOf)
    gate.resolve()
    await flush()

    await act(async () => {
      fake.emit({ terminalId: 't1', offset: 0, data: new TextEncoder().encode('$ ls\r\n') })
    })

    expect(written).toBe('$ ls\r\n')
    expect(terminalStoreOf('ses-1').cursors.get('t1')).toBe(6)
  })
})
