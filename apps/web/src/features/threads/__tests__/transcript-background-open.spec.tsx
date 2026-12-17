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
  it('stays open when a card lands and again when the answer arrives', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    const view = await mountLive({
      rewind: null,
      working: true,
      rows: runningRows(),
      answers: new Set(),
      spawns: feedOf({ spawns: [] }),
    })

    await openFold()
    expect(foldOpen()).toBe('true')

    await view.render({
      rewind: null,
      working: true,
      rows: runningRows(),
      answers: new Set(),
      spawns: feedOf({ spawns: [spawn] }),
    })
    expect(foldOpen()).toBe('true')

    await view.render({
      rewind: null,
      working: false,
      rows: answeredRows(),
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })
    expect(foldOpen()).toBe('true')

    await view.done()
  })

  it('shows the open run with its running work still collapsed', async () => {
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

    expect(foldOpen()).toBe('false')

    await openFold()

    expect(foldOpen()).toBe('true')
    expect(document.body.querySelector('[data-slot="work-summary"]')).not.toBeNull()
    expect(document.body.textContent).not.toContain('ran c1')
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
