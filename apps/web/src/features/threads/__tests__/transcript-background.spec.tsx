import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { ETranscriptKind } from '../data/transcript-items'
import {
  at,
  callAt,
  feedOf,
  follows,
  openFold,
  reportOf,
  rowsOf,
  runningRows,
  spawnOf,
} from './transcript-background-fixtures'
import { mountWith } from './transcript-mount'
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

describe('background work consolidation', () => {
  it('puts the card of a sub-agent that ended after the reply below it, after the folded work', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: rowsOf({ answer: 'Final answer' }),
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(follows('Worked for', 'Final answer')).toBe(true)
    expect(follows('Final answer', 'vault audit')).toBe(true)
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('restores the original order, including a card that landed after the answer', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: rowsOf({ answer: 'Final answer' }),
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    await openFold()

    expect(follows('Final answer', 'vault audit')).toBe(true)
    expect(document.getElementById('agent-spawn-thr_child')).not.toBeNull()
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('consumes a landed report into the card instead of drawing it again', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: [
        ...rowsOf({ answer: 'Final answer' }),
        reportOf({ agentId: 'thr_child', intent: 'vault audit' }),
      ],
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
    expect(document.body.textContent).not.toContain('reported')
  })

  it('keeps a running turn with landed cards unfolded', async () => {
    const first = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    const second = { ...spawnOf({ agentId: 'thr_other', intent: 'token audit' }), at: at(2) }
    await mountWith({
      rewind: null,
      working: true,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
      ],
      answers: new Set(),
      spawns: feedOf({ spawns: [first, second] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
    expect(document.body.querySelector('[data-slot="work-summary"]')).not.toBeNull()
    expect(follows('Ran 1 command', 'vault audit')).toBe(true)
    expect(follows('Ran 1 command', 'token audit')).toBe(true)
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
    expect(document.querySelectorAll('[id="agent-spawn-thr_other"]')).toHaveLength(1)
  })

  it('shows the live work and the landed card inline', async () => {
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

    expect(document.body.textContent).toContain('Ran 1 command')
    expect(document.body.textContent).toContain('ran c1')
    expect(follows('ran c1', 'vault audit')).toBe(true)
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('does not fold a running turn when a landed sub-agent card arrives', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      working: true,
      rows: runningRows(),
      answers: new Set(),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('puts the card below a reply when the run has no work of its own', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        {
          kind: ETranscriptKind.Agent,
          id: 'a1',
          text: 'Final answer',
          streaming: false,
          at: at(2),
        },
      ],
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
    expect(follows('Final answer', 'vault audit')).toBe(true)
  })

  it('keeps the work unfolded when no turn marker names an answer, with the card below the reply', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
        {
          kind: ETranscriptKind.Agent,
          id: 'a1',
          text: 'Final answer',
          streaming: false,
          at: at(2),
        },
      ],
      answers: new Set(),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
    expect(follows('Ran 1 command', 'Final answer')).toBe(true)
    expect(follows('Final answer', 'vault audit')).toBe(true)
  })

  it('draws a live turn that absorbed a shell ending as an ordinary turn, not a background run', async () => {
    await mountWith({
      rewind: null,
      working: true,
      rows: runningRows(),
      answers: new Set(),
      spawns: feedOf({ spawns: [] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
    expect(document.body.querySelector('[data-slot="work-summary"]')).not.toBeNull()
    expect(document.body.textContent).toContain('Ran 1 command')
    expect(document.body.textContent).toContain('Working for')
  })
})
