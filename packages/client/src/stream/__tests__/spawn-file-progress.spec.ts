import { expect, it } from 'bun:test'
import {
  EAgentStart,
  EAgentStatus,
  ECompactionAnchor,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { spawnItemsOf } from '../../transcript/spawns'
import { applyPage, EMPTY_WINDOW, type SessionWindow } from '../session-window'
import { transcriptEventsOf } from '../transcript-events'
import { headOf, mintEvents } from './support'

const agentId = toThreadId('child')
const other = toThreadId('other')
const agent = { agentId, agentType: 'builder', intent: 'edit' }
const spawn = { ...agent, type: 'agent-spawned', mode: EAgentStart.Fresh } as const
const first = { count: 1, added: 1, removed: 0 }
const second = { count: 2, added: 4, removed: 1 }
const final = { count: 2, added: 6, removed: 2 }
const bodies: RecordEventBody[] = [
  spawn,
  { ...spawn, agentId: other },
  { type: 'agent-files-changed', agentId, filesChanged: first },
  { type: 'agent-files-changed', agentId, filesChanged: second },
  {
    ...agent,
    type: 'agent-ended',
    status: EAgentStatus.Finished,
    prose: 'done',
    turns: 3,
    toolCalls: 3,
    filesChanged: final,
  },
]

const rows = (window: SessionWindow) =>
  spawnItemsOf({
    events: transcriptEventsOf(window.events),
    lifecycle: transcriptEventsOf(window.foldable),
  })

it('keeps the last totals for each running agent after the parent compacts', () => {
  const events = mintEvents({
    bodies: [
      ...bodies.slice(0, 4),
      { type: 'agent-files-changed', agentId: other, filesChanged: first },
      {
        type: 'history-summarised',
        fromSeq: 3,
        throughSeq: 5,
        anchor: ECompactionAnchor.Prefix,
        summary: 'edits',
      },
    ],
  })
  const window = applyPage({ window: EMPTY_WINDOW, page: { events, head: headOf(events) } })
  expect(rows(window).map((item) => item.files)).toEqual([second, first])
  expect(
    window.durable
      .filter((event) => event.type === 'agent-files-changed')
      .map((event) => event.seq),
  ).toEqual([4, 5])
})

it('replaces only the editing sub-agent’s totals on each page, then uses its ending', () => {
  const events = mintEvents({ bodies })
  const initial = applyPage({
    window: EMPTY_WINDOW,
    page: { events: events.slice(0, 3), head: { seq: 3, hash: 'a' } },
  })
  const before = rows(initial)
  expect(before[0]).toMatchObject({ status: EAgentStatus.Running, files: first })
  expect(before[1]).not.toHaveProperty('files')
  const updated = applyPage({
    window: initial,
    page: { events: events.slice(2, 4), head: { seq: 4, hash: 'b' } },
  })
  expect(rows(updated)[0]).toMatchObject({ status: EAgentStatus.Running, files: second })
  expect(before[0]?.files).toEqual(first)
  const done = applyPage({
    window: updated,
    page: { events: events.slice(4), head: { seq: 5, hash: 'c' } },
  })
  expect(rows(done)[0]).toMatchObject({
    status: EAgentStatus.Finished,
    files: final,
    result: 'done',
  })
})
