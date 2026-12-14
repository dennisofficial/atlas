import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EWorkAction } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { ETranscriptKind, type TranscriptRow } from '../data/transcript-items'
import { mountLive, mountWith } from './transcript-mount'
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

const user = (): TranscriptRow => ({
  kind: ETranscriptKind.User,
  id: 'evt_u',
  text: 'please do it',
  at: at(0),
})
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
  user(),
  tools('t1', 5),
  agent('evt_a1', 'intermediate update', 10),
  tools('t2', 15),
  agent('evt_a2', 'final answer', 170),
]

const divider = () =>
  document.body.querySelector<HTMLButtonElement>('button[data-slot="worked-divider"]')
const text = () => document.body.textContent ?? ''

describe('ended turn fold', () => {
  it('shows the divider and the final message, and hides the folded body', async () => {
    await mountWith({ rewind: null, rows, working: false })

    expect(divider()?.getAttribute('aria-expanded')).toBe('false')
    expect(divider()?.textContent).toContain('Worked for 2m 50s')
    expect(text()).toContain('final answer')
    expect(text()).not.toContain('intermediate update')
  })

  it('opens the folded body in place when the divider is clicked', async () => {
    await mountWith({ rewind: null, rows, working: false })

    await act(async () => divider()?.click())

    expect(divider()?.getAttribute('aria-expanded')).toBe('true')
    expect(text()).toContain('intermediate update')
    expect(text()).toContain('final answer')
  })

  it('renders a running turn exactly as before, with no divider', async () => {
    await mountWith({ rewind: null, rows, working: true })

    expect(divider()).toBeNull()
    expect(text()).toContain('intermediate update')
  })

  it('folds a turn once it stops working', async () => {
    const mounted = await mountLive({ rewind: null, rows, working: true })
    expect(divider()).toBeNull()
    expect(text()).toContain('intermediate update')

    await mounted.render({ rewind: null, rows, working: false })

    expect(divider()?.getAttribute('aria-expanded')).toBe('false')
    expect(text()).not.toContain('intermediate update')
    expect(text()).toContain('final answer')
    await mounted.done()
  })

  it('never hides a reply that the turn continued after while it still works', async () => {
    const continued = [
      user(),
      tools('t1', 5),
      agent('evt_a1', 'reply A', 10),
      tools('t2', 15),
      agent('evt_a2', 'reply B', 20),
    ]
    const mounted = await mountLive({ rewind: null, rows: continued, working: true })

    expect(divider()).toBeNull()
    expect(text()).toContain('reply A')
    expect(text()).toContain('reply B')

    await mounted.render({ rewind: null, rows: continued, working: false })

    expect(text()).toContain('reply B')
    expect(text()).not.toContain('reply A')
    await mounted.done()
  })

  it('summarises the files the turn changed', async () => {
    const edited: TranscriptRow = {
      kind: ETranscriptKind.Tools,
      id: 't_edit',
      calls: [
        {
          id: 'c_edit',
          kind: EToolKind.Edit,
          state: EToolState.Done,
          label: 'edit a.ts',
          path: 'a.ts',
          work: {
            action: EWorkAction.Edit,
            path: 'a.ts',
            running: false,
            failed: false,
            live: 'Editing a.ts',
          },
        },
      ],
      at: at(5),
    }
    await mountWith({
      rewind: null,
      rows: [
        user(),
        edited,
        agent('evt_a1', 'intermediate', 10),
        tools('t2', 15),
        agent('evt_a', 'done', 20),
      ],
      working: false,
    })

    expect(divider()?.textContent).toContain('1 file')
  })
})

const steerUser = (id: string, second: number): TranscriptRow => ({
  kind: ETranscriptKind.User,
  id,
  text: 'actually, also lint it',
  steer: true,
  at: at(second),
})

const requestRow = (id: string, second: number): TranscriptRow => ({
  kind: ETranscriptKind.Request,
  id,
  text: 'Run the tests?',
  callId: `${id}-call`,
  prompt: 'Run the tests?',
  state: 'pending',
  at: at(second),
})

const dividerTexts = () =>
  [...document.body.querySelectorAll('button[data-slot="worked-divider"]')].map(
    (node) => node.textContent ?? '',
  )

describe('ended turn fold labels', () => {
  it('labels a stopped turn as you stopped after the span', async () => {
    await mountWith({
      rewind: null,
      rows: [
        user(),
        tools('t1', 5),
        agent('evt_a1', 'intermediate update', 10),
        tools('t2', 15),
        { ...agent('evt_a2', 'final answer', 170), stopped: true },
      ],
      working: false,
    })

    expect(divider()?.textContent).toContain('You stopped after 2m 50s')
    expect(text()).toContain('Stopped')
  })

  it('shows the stopped line while folded for a turn that ends on stopped work', async () => {
    const stoppedThought: TranscriptRow = {
      kind: ETranscriptKind.Thought,
      id: 'th_stop',
      text: 'investigating',
      streaming: false,
      heldOpen: false,
      stopped: true,
      at: at(20),
    }
    await mountWith({
      rewind: null,
      rows: [user(), tools('t1', 5), agent('evt_a1', 'on it', 10), stoppedThought],
      working: false,
    })

    expect(divider()?.textContent).toContain('You stopped after')
    expect(text()).toContain('Stopped')
    expect(text()).not.toContain('on it')
  })

  it('splits a steered turn into worked then continued', async () => {
    await mountWith({
      rewind: null,
      rows: [
        user(),
        tools('t1', 5),
        agent('evt_a1', 'first pass done', 10),
        steerUser('evt_steer', 12),
        tools('t2', 15),
        agent('evt_a2', 'second pass done', 20),
        tools('t3', 22),
        agent('evt_a3', 'wrapped up', 25),
      ],
      working: false,
    })

    const labels = dividerTexts()
    expect(labels.some((label) => label.includes('Worked for'))).toBe(true)
    expect(labels.some((label) => label.includes('Continued for'))).toBe(true)
  })

  it('opens the run after an answered request as continued', async () => {
    await mountWith({
      rewind: null,
      rows: [
        user(),
        tools('t1', 2),
        agent('evt_a1', 'asked first', 4),
        tools('t_b', 6),
        agent('evt_ab', 'still asking', 8),
        requestRow('evt_req', 10),
        tools('t2', 12),
        agent('evt_a2', 'answered after request', 15),
        tools('t3', 17),
        agent('evt_a3', 'wrapped up', 20),
      ],
      working: false,
    })

    const labels = dividerTexts()
    expect(labels.some((label) => label.includes('Worked for'))).toBe(true)
    expect(labels.some((label) => label.includes('Continued for'))).toBe(true)
  })

  it('keeps a failed call visible while folded', async () => {
    const failed: TranscriptRow = {
      kind: ETranscriptKind.Tools,
      id: 't_fail',
      calls: [
        {
          id: 'c_ok',
          name: 'bash',
          kind: EToolKind.Shell,
          state: EToolState.Done,
          label: 'ls',
          work: {
            action: EWorkAction.Command,
            path: null,
            running: false,
            failed: false,
            live: 'ls',
          },
        },
        {
          id: 'c_fail',
          name: 'bash',
          kind: EToolKind.Shell,
          state: EToolState.Error,
          label: 'cat missing',
          errorText: 'no such file',
          work: {
            action: EWorkAction.Command,
            path: null,
            running: false,
            failed: true,
            live: 'cat missing',
          },
        },
      ],
      at: at(8),
    }
    await mountWith({
      rewind: null,
      rows: [
        user(),
        failed,
        agent('evt_a1', 'retrying', 12),
        tools('t2', 15),
        agent('evt_a', 'done', 20),
      ],
      working: false,
    })

    expect(divider()).not.toBeNull()
    expect(text()).toContain('no such file')
  })

  it('renders a turn open when the fold would hide only one part', async () => {
    await mountWith({
      rewind: null,
      rows: [user(), tools('t1', 5), agent('evt_a', 'done', 10)],
      working: false,
    })

    expect(divider()).toBeNull()
    expect(text()).toContain('Worked for')
  })
})
