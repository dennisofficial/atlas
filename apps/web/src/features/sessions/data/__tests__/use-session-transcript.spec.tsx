import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { chainEvents, toRunId, toThreadId } from '@dltech/atlas-core'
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
  function Probe({ value }: { value: Snapshot }) {
    useSessionTranscript({ snapshot: value })
    return null
  }
  const { createRoot } = await import('react-dom/client')
  const root: Root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe value={snapshot} />))
  return {
    rerender: (value: Snapshot) => act(async () => root.render(<Probe value={value} />)),
    unmount: () => act(async () => root.unmount()),
  }
}

describe('useSessionTranscript', () => {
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
