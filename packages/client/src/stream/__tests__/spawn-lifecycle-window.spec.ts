import { describe, expect, it } from 'bun:test'

import {
  EAgentStart,
  EAgentStatus,
  ECompactionAnchor,
  toThreadId,
  type Event,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { spawnItemsOf, spawnRunning } from '../../transcript/spawns'
import { applyPage, EMPTY_WINDOW, type SessionWindow } from '../session-window'
import { windowOfBase } from '../session-base'
import { transcriptEventsOf } from '../transcript-events'
import { mintEvents } from './support'

const AGENT = toThreadId('thr_child')

const bodies: RecordEventBody[] = [
  {
    type: 'agent-spawned',
    agentId: AGENT,
    agentType: 'explore',
    intent: 'vault audit',
    mode: EAgentStart.Fresh,
  },
  { type: 'user-said', text: 'keep going' },
  {
    type: 'agent-ended',
    agentId: AGENT,
    agentType: 'explore',
    intent: 'vault audit',
    status: EAgentStatus.Finished,
    prose: 'Found 3 issues',
    turns: 2,
    toolCalls: 5,
  },
  {
    type: 'history-summarised',
    fromSeq: 2,
    throughSeq: 3,
    anchor: ECompactionAnchor.Prefix,
    summary: 'the middle',
  },
]

const replay = (): { window: SessionWindow; all: ReturnType<typeof mintEvents> } => {
  const all = mintEvents({ bodies })
  const page = { events: JSON.parse(JSON.stringify(all)) as unknown[], head: { seq: 4, hash: 'h' } }
  return { window: applyPage({ window: EMPTY_WINDOW, page }), all }
}

const itemsOf = (window: SessionWindow, lifecycle: readonly Event[]) =>
  spawnItemsOf({ events: transcriptEventsOf(window.events), lifecycle })

describe('a spawn whose ending a compaction span hides', () => {
  it('hides the ending from the agent but keeps it in the transcript', () => {
    const { window } = replay()
    expect(window.events.map((event) => event.type)).toEqual([
      'agent-spawned',
      'user-said',
      'agent-ended',
      'history-summarised',
    ])
    expect(window.agentEvents.map((event) => event.type)).toEqual([
      'agent-spawned',
      'history-summarised',
    ])
    expect(window.foldable.map((event) => event.type)).toContain('agent-ended')
  })

  it('reports the spawn as done when the transcript supplies the ending', () => {
    const { window } = replay()
    const [item] = spawnItemsOf({ events: transcriptEventsOf(window.events) })
    expect(item).toBeDefined()
    expect(spawnRunning(item as NonNullable<typeof item>)).toBe(false)
  })

  it('reports the spawn as running when only the agent events are folded', () => {
    const { window } = replay()
    const [item] = spawnItemsOf({ events: transcriptEventsOf(window.agentEvents) })
    expect(item).toBeDefined()
    expect(spawnRunning(item as NonNullable<typeof item>)).toBe(true)
  })

  it('reports the spawn as done when the foldable events supply the ending', () => {
    const { window } = replay()
    const [item] = itemsOf(window, transcriptEventsOf(window.foldable))
    expect(item).toMatchObject({
      agentId: AGENT,
      status: EAgentStatus.Finished,
      result: 'Found 3 issues',
    })
    expect(item?.endedAt).toBeDefined()
    expect(item === undefined ? true : spawnRunning(item)).toBe(false)
  })

  it('carries the hidden ending in a tail base durable', () => {
    const { window } = replay()
    const base = {
      type: 'base' as const,
      id: 's1',
      cursor: { seq: 4, hash: 'h' },
      visibility: JSON.parse(JSON.stringify(window.visibility)),
      view: JSON.parse(JSON.stringify(window.view)),
      durable: JSON.parse(JSON.stringify(window.durable)),
      commandLog: [],
    }
    const based = windowOfBase({ message: base })
    expect(based).toBeDefined()
    const lifecycle = transcriptEventsOf(based?.foldable ?? [])
    expect(lifecycle.map((event) => event.type)).toContain('agent-ended')
    const child = spawnItemsOf({
      events: transcriptEventsOf(window.events),
      lifecycle,
    })
    expect(child[0]).toMatchObject({ status: EAgentStatus.Finished })
  })
})
