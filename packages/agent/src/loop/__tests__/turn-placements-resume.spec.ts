import { describe, expect, it } from 'bun:test'

import { toCallId, toRunId } from '@dltech/atlas-core'

import { THREAD, sayDraft } from '../../__tests__/exit-fixture'
import { PauseSignal } from '../pause-signal'
import { ETurnStatus } from '../turn-outcome'
import { filesRig, GatedUploads, ticks, UPLOAD } from './gated-uploads.fixture'

const leftBehind = async (uploads: GatedUploads) => {
  const rig = filesRig({ uploads, script: [{ text: 'done' }] })
  await rig.record.append({
    threadId: THREAD,
    runId: toRunId('run-a'),
    drafts: [
      { ...sayDraft('run a.sh'), uploads: [UPLOAD] },
      { type: 'assistant-said', parts: [] },
      { type: 'tool-called', callId: toCallId('c1'), name: 'read', input: {}, ordinal: 0 },
    ],
  })
  return rig
}

describe('a file the last host left behind with a tool call pending', () => {
  it('is placed before the tool runs', async () => {
    const uploads = new GatedUploads()
    const rig = await leftBehind(uploads)

    const turn = rig.runner.resume({ threadId: THREAD })
    await ticks()
    expect(uploads.calls).toBe(1)
    expect(rig.read.invocations).toHaveLength(0)

    uploads.arrive()
    await turn
    expect(rig.read.invocations).toHaveLength(1)
    expect(rig.record.factsOf(THREAD)).toHaveLength(1)
    expect(uploads.calls).toBe(1)
  })

  it('lets the turn go at once when it is paused again', async () => {
    const uploads = new GatedUploads()
    const pause = new PauseSignal()
    const rig = await leftBehind(uploads)

    const turn = rig.runner.resume({ threadId: THREAD, pause })
    await ticks()
    pause.pause()

    expect((await turn).status).toBe(ETurnStatus.HandoffPaused)
    expect(uploads.aborted).toBe(1)
    expect(rig.read.invocations).toHaveLength(0)
    expect(rig.record.factsOf(THREAD)).toEqual([])
  }, 2_000)

  it('fails the turn before the tool runs when the copy fails', async () => {
    const uploads = new GatedUploads()
    const rig = await leftBehind(uploads)

    const turn = rig.runner.resume({ threadId: THREAD })
    await ticks()
    uploads.fail(new Error('store down'))

    await expect(turn).rejects.toThrow('store down')
    expect(rig.read.invocations).toHaveLength(0)
  })
})
