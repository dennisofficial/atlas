import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EWorkAction } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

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

const at = (second: number): string => new Date(Date.UTC(2026, 10, 29, 10, 0, second)).toISOString()

const agent = (id: string, text: string, second: number): TranscriptRow => ({
  kind: ETranscriptKind.Agent,
  id,
  text,
  streaming: false,
  at: at(second),
})

const tools = (id: string, second: number): TranscriptRow => ({
  kind: ETranscriptKind.Tools,
  id,
  calls: [
    {
      id: `${id}-0`,
      kind: EToolKind.Shell,
      state: EToolState.Done,
      label: 'ls',
      work: {
        action: EWorkAction.Command,
        path: null,
        running: false,
        failed: false,
        live: 'Running ls',
      },
    },
  ],
  at: at(second),
})

const rows: TranscriptRow[] = [
  { kind: ETranscriptKind.User, id: 'evt_u', text: 'please do it', at: at(0) },
  tools('t1', 5),
  agent('evt_a1', 'intermediate update', 10),
  tools('t2', 15),
  agent('evt_a2', 'final answer', 170),
]

const divider = () =>
  document.body.querySelector<HTMLButtonElement>('button[data-slot="worked-divider"]')
const endControl = () =>
  document.body.querySelector<HTMLButtonElement>('button[data-slot="run-collapse"]')
const text = () => document.body.textContent ?? ''

describe('ended turn fold end control', () => {
  it('offers no end control while the turn is folded', async () => {
    await mountWith({ rewind: null, rows, working: false })

    expect(endControl()).toBeNull()
  })

  it('ends the open body with a control that sits before the final answer', async () => {
    await mountWith({ rewind: null, rows, working: false })

    await act(async () => divider()?.click())

    const control = endControl()
    expect(control).not.toBeNull()
    const answer = [...document.body.querySelectorAll('*')].find(
      (node) => node.children.length === 0 && node.textContent === 'final answer',
    )
    expect(answer).toBeDefined()
    expect(
      control !== null &&
        answer !== undefined &&
        Boolean(control.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)
  })

  it('folds the turn again from the end control', async () => {
    await mountWith({ rewind: null, rows, working: false })
    await act(async () => divider()?.click())

    await act(async () => endControl()?.click())

    expect(divider()?.getAttribute('aria-expanded')).toBe('false')
    expect(endControl()).toBeNull()
    expect(text()).not.toContain('intermediate update')
    expect(text()).toContain('final answer')
  })
})
