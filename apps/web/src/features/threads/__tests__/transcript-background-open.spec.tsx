import { act } from 'react'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { ETranscriptKind } from '../data/transcript-items'
import {
  at,
  answeredRows,
  callAt,
  feedOf,
  foldOpen,
  openFold,
  runningRows,
  spawnOf,
} from './transcript-background-fixtures'
import { mountLive, mountWith } from './transcript-mount'
import { installVirtuaViewport } from './virtua-viewport'

let restoreViewport = () => {}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  restoreViewport = installVirtuaViewport()
})

afterAll(async () => {
  restoreViewport()
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('a run the operator opened while it runs', () => {
  it('stays an ordinary turn while a card lands, and folds only once the run ends', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    const view = await mountLive({
      rewind: null,
      working: true,
      rows: runningRows(),
      answers: new Set(),
      spawns: feedOf({ spawns: [] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)

    await view.render({
      rewind: null,
      working: true,
      rows: runningRows(),
      answers: new Set(),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)

    await view.render({
      rewind: null,
      working: false,
      rows: answeredRows(),
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(1)
    expect(foldOpen()).toBe('false')
    await openFold()
    expect(foldOpen()).toBe('true')

    await view.done()
  })

  it('shows a running turn with its landed card inline and its work summarized', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      working: true,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
      ],
      answers: new Set(),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
    expect(document.body.querySelector('[data-slot="work-summary"]')).not.toBeNull()
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('still opens running work inside an ordinary turn', async () => {
    await mountWith({
      rewind: null,
      working: true,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
      ],
      answers: new Set(),
      spawns: feedOf({ spawns: [] }),
    })

    expect(document.body.textContent).toContain('ran c1')
  })
})

const collapseButton = () =>
  document.body.querySelector<HTMLButtonElement>('button[data-slot="run-collapse"]')

const chatItems = () => [...document.body.querySelectorAll('[data-chat-item-id]')]

const collapseClick = () => act(async () => collapseButton()?.click())

const openRunWithSpawn = async () => {
  const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
  await mountWith({
    rewind: null,
    working: false,
    rows: answeredRows(),
    answers: new Set(['a1']),
    spawns: feedOf({ spawns: [spawn] }),
  })
  await openFold()
}

describe('collapsing an open run from its end', () => {
  it('offers Collapse run as the last item of an open run', async () => {
    await openRunWithSpawn()

    expect(foldOpen()).toBe('true')
    expect(collapseButton()).not.toBeNull()
    const items = chatItems()
    const collapseIndex = items.findIndex((item) => item.contains(collapseButton()))
    expect(collapseIndex).toBe(items.length - 2)
    expect(items.at(-1)?.querySelector('[id="agent-spawn-thr_child"]')).not.toBeNull()
  })

  it('folds the run and removes the control once it is clicked', async () => {
    await openRunWithSpawn()

    await collapseClick()

    expect(foldOpen()).toBe('false')
    expect(collapseButton()).toBeNull()
    expect(document.body.textContent).not.toContain('Collapse run')
  })

  it('offers no end control while the run is folded', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      working: false,
      rows: answeredRows(),
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(foldOpen()).toBe('false')
    expect(collapseButton()).toBeNull()
  })
})
