import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import {
  chainEvents,
  EMcpTaskStatus,
  EMPTY_PENDING,
  toCallId,
  toRunId,
  toThreadId,
} from '@dltech/atlas-core'
import { EStreamBlockKind } from '@dltech/atlas-protocol'
import { ETranscriptKind } from '@/features/threads/data/transcript-kind'
import { STORY_VIEW as sessionViewFixture } from '../../panel/session-file-viewer.story-fixtures'

import * as sessionTranscript from '../session-transcript'
import { useSessionTranscript } from '../use-session-transcript'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(() => unregisterDom())

type Snapshot = Pick<SessionSnapshot, 'events' | 'foldable' | 'overlay' | 'view'>

const events = chainEvents({
  threadId: toThreadId('thread-1'),
  runId: toRunId('run-1'),
  epoch: 1,
  at: '2026-11-05T10:00:00.000Z',
  from: undefined,
  bodies: [{ type: 'user-said', text: 'hello' }],
})

const overlayOf = (text: string): Snapshot['overlay'] => ({
  key: { runId: 'run-1', step: 1, attempt: 0 },
  afterSeq: 1,
  blocks: [{ block: 't0', kind: EStreamBlockKind.Text, text }],
  ended: false,
})

const toolOutputs = new Map()

const mount = async (snapshot: Snapshot) => {
  const views: sessionTranscript.SessionTranscript[] = []
  function Probe({ value }: { value: Snapshot }) {
    views.push(
      useSessionTranscript({
        snapshot: { status: undefined, toolOutputs, pending: EMPTY_PENDING, ...value },
      }),
    )
    return null
  }
  const { createRoot } = await import('react-dom/client')
  const root: Root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe value={snapshot} />))
  return {
    latest: () => views.at(-1),
    rerender: (value: Snapshot) => act(async () => root.render(<Probe value={value} />)),
    unmount: () => act(async () => root.unmount()),
  }
}

describe('useSessionTranscript', () => {
  it('updates only a task’s call when the view changes without new events', async () => {
    const name = 'mcp__cubix-hosts__check_request'
    const task = {
      id: 'task-1',
      threadId: 'thread-1',
      toolCallId: 'c1',
      server: 'cubix-hosts',
      tool: 'check_request',
      startedAt: '2026-11-05T10:00:00.000Z',
      status: EMcpTaskStatus.Working,
    }
    const history = chainEvents({
      threadId: toThreadId(task.threadId),
      runId: toRunId('run-1'),
      epoch: 1,
      at: task.startedAt,
      from: undefined,
      bodies: [
        { type: 'tool-called', callId: toCallId('c1'), name, input: {}, ordinal: 0 },
        { type: 'tool-called', callId: toCallId('c2'), name, input: {}, ordinal: 1 },
        { type: 'tool-result', callId: toCallId('c1'), name, output: {} },
        { type: 'tool-result', callId: toCallId('c2'), name, output: {} },
      ],
    })
    const snapshot = { events: history, foldable: history, overlay: undefined }
    const probe = await mount(snapshot)
    const calls = () =>
      probe
        .latest()
        ?.items.flatMap((item) => (item.kind === ETranscriptKind.Tools ? item.calls : [])) ?? []
    expect(calls().map((call) => call.id)).toEqual(['c1', 'c2'])
    const [first, other] = calls()
    expect(first?.view?.serverTask).toBeUndefined()
    await probe.rerender({ ...snapshot, view: { ...sessionViewFixture, mcpTasks: [task] } })
    const opened = probe.latest()
    expect(calls()[0]).toMatchObject({
      elapsed: 'Running on the server',
      view: { serverTask: true },
    })
    expect(calls()[1]).toBe(other)
    await probe.rerender({
      ...snapshot,
      view: { ...sessionViewFixture, mcpTasks: [{ ...task, statusMessage: 'Waiting' }] },
    })
    expect(probe.latest()).toBe(opened)
    const openCall = calls()[0]
    await probe.rerender({
      ...snapshot,
      view: {
        ...sessionViewFixture,
        mcpTasks: [task, { ...task, id: 'task-2', toolCallId: 'c2' }],
      },
    })
    expect(calls()[0]).toBe(openCall)
    expect(calls()[1]?.elapsed).toBe('Running on the server')
    await probe.rerender({ ...snapshot, view: { ...sessionViewFixture, mcpTasks: [] } })
    expect(calls()[0]?.view?.serverTask).toBeUndefined()
    expect(calls()[0]?.elapsed).toBe(first?.elapsed)
    expect(calls()[1]).toBe(other)
    await probe.unmount()
  })

  it('reuses the feed and tool details while the reply streams but not when history changes', async () => {
    const history = chainEvents({
      threadId: toThreadId('thread-1'),
      runId: toRunId('run-1'),
      epoch: 1,
      at: '2026-11-05T10:00:00.000Z',
      from: undefined,
      bodies: [
        {
          type: 'tool-called',
          callId: toCallId('c1'),
          name: 'read',
          input: { path: 'a' },
          ordinal: 0,
        },
      ],
    })
    const first = { events: history, foldable: history, overlay: overlayOf('Hel') }
    const probe = await mount(first)
    const before = probe.latest()
    const toolOf = () => {
      const row = probe.latest()?.items[0]
      if (!row || !('calls' in row)) throw new Error('expected a tool row')
      return row.calls[0]
    }
    const tool = toolOf()
    await probe.rerender({ ...first, overlay: overlayOf('Hello') })
    expect(probe.latest()?.items.at(-1)).toMatchObject({ text: 'Hello' })
    expect(toolOf()).toBe(tool)
    expect(probe.latest()?.spawns).toBe(before?.spawns)
    await probe.rerender({ ...first, foldable: [...history] })
    expect(probe.latest()?.spawns).not.toBe(before?.spawns)
    await probe.unmount()
  })

  it('rebuilds the durable rows when events change, not on every streamed delta', async () => {
    const durable = spyOn(sessionTranscript, 'sessionDurableOf')
    const view = spyOn(sessionTranscript, 'sessionTranscriptWith')
    const first: Snapshot = { events, foldable: events, overlay: undefined }
    const probe = await mount(first)
    await probe.rerender({ ...first, overlay: overlayOf('Hel') })
    await probe.rerender({ ...first, overlay: overlayOf('Hello') })
    expect(durable).toHaveBeenCalledTimes(1)
    expect(view).toHaveBeenCalledTimes(3)
    await probe.rerender({ events: [...events], foldable: events, overlay: undefined })
    expect(durable).toHaveBeenCalledTimes(2)
    await probe.unmount()
    durable.mockRestore()
    view.mockRestore()
  })
})
