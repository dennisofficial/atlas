import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { chainEvents, toCallId, toRunId, toThreadId } from '@dltech/atlas-core'
import { EStreamBlockKind } from '@dltech/atlas-protocol'

import * as sessionTranscript from '../session-transcript'
import { useSessionTranscript } from '../use-session-transcript'

beforeAll(() => registerDom())
afterAll(() => unregisterDom())

type Snapshot = Pick<SessionSnapshot, 'events' | 'foldable' | 'overlay'>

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

const mount = async (snapshot: Snapshot) => {
  const views: sessionTranscript.SessionTranscript[] = []
  function Probe({ value }: { value: Snapshot }) {
    views.push(useSessionTranscript({ snapshot: value }))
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
