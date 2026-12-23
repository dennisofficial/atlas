import { describe, expect, it } from 'bun:test'

import { EUploadState } from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { THREAD } from '../../__tests__/exit-fixture'
import { PauseSignal } from '../pause-signal'
import { ETurnStatus } from '../turn-outcome'
import {
  filesRig,
  GatedUploads,
  PLACED,
  readCall,
  READY,
  say,
  ticks,
} from './gated-uploads.fixture'

describe('a file of the current message', () => {
  it('does not hold the model call, which already names the path', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ text: 'got it' }] })

    const turn = say(rig)
    await ticks()

    expect(uploads.calls).toBe(1)
    expect(rig.model.requests).toHaveLength(1)
    expect(JSON.stringify(rig.model.requests[0]?.assembled)).toContain(PLACED)
    uploads.arrive()
    expect((await turn).status).toBe(ETurnStatus.Completed)
  })

  it('is in the sandbox and recorded before a tool runs', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ calls: [readCall('c1')] }, { text: 'done' }] })

    const turn = say(rig)
    await ticks()
    expect(rig.model.requests).toHaveLength(1)
    expect(rig.read.invocations).toHaveLength(0)

    uploads.arrive()
    await turn

    expect(rig.read.invocations).toHaveLength(1)
    expect(uploads.calls).toBe(1)
    expect(rig.record.factsOf(THREAD).map((fact) => fact.value)).toEqual([READY])
  })

  it('sends the same text for the message before and after the file arrives', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ calls: [readCall('c1')] }, { text: 'done' }] })

    const turn = say(rig)
    await ticks()
    uploads.arrive()
    await turn

    const [first, second] = rig.model.requests.map((request) => request.assembled.messages[0])
    expect(first).toBeDefined()
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
  })

  it('is recorded before the reply of a step that calls no tool', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ text: 'got it' }] })
    const replies = () =>
      rig.record.eventsOf(THREAD).filter((event) => event.type === 'assistant-said')

    const turn = say(rig)
    await ticks()
    expect(rig.model.requests).toHaveLength(1)
    expect(replies()).toHaveLength(0)
    uploads.arrive()
    await turn

    expect(replies()).toHaveLength(1)
    expect(rig.record.factsOf(THREAD)).toHaveLength(1)
  })

  it('still lands with its reply when a drain pauses the turn after the model answered', async () => {
    const uploads = new GatedUploads()
    const pause = new PauseSignal()
    const rig = filesRig({ uploads, script: [{ text: 'got it' }] })

    const turn = say(rig, { pause })
    await ticks()
    pause.pause()
    expect(pause.stepSettling).toBe(true)
    await ticks()
    expect(uploads.aborted).toBe(0)
    uploads.arrive()

    expect((await turn).status).toBe(ETurnStatus.Completed)
    expect(rig.record.factsOf(THREAD)).toHaveLength(1)
  })

  it('holds the model call when the port cannot name its path', async () => {
    const uploads = new GatedUploads({ namesPaths: false })
    const rig = filesRig({ uploads, script: [{ text: 'got it' }] })

    const turn = say(rig)
    await ticks()
    expect(rig.model.requests).toHaveLength(0)
    uploads.arrive()
    await turn

    expect(JSON.stringify(rig.model.requests[0]?.assembled)).toContain(PLACED)
  })

  it('tells the next step when its bytes turn out to be gone', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ calls: [readCall('c1')] }, { text: 'done' }] })

    const turn = say(rig)
    await ticks()
    uploads.arrive({ state: EUploadState.Missing })
    await turn

    expect(JSON.stringify(rig.model.requests[1]?.assembled)).toContain('a.sh: no longer available')
  })
})

describe('a file that never arrives', () => {
  it('fails the turn before a tool runs', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ calls: [readCall('c1')] }] })

    const turn = say(rig)
    await ticks()
    uploads.fail(new Error('store down'))

    await expect(turn).rejects.toThrow('store down')
    expect(rig.read.invocations).toHaveLength(0)
    expect(rig.record.factsOf(THREAD)).toEqual([])
  })

  it('keeps the answer of a turn that needed no tool, and records no placement', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ text: 'got it' }] })

    const turn = say(rig)
    await ticks()
    uploads.fail(new Error('store down'))

    expect((await turn).status).toBe(ETurnStatus.Completed)
    expect(rig.record.factsOf(THREAD)).toEqual([])
  })
})

describe('a turn that stops while a file is on its way', () => {
  it('lets a paused turn go at once and cancels the copy', async () => {
    const uploads = new GatedUploads()
    const pause = new PauseSignal()
    const rig = filesRig({ uploads, script: [{ calls: [readCall('c1')] }] })

    const turn = say(rig, { pause })
    await ticks()
    pause.pause()

    expect((await turn).status).toBe(ETurnStatus.HandoffPaused)
    expect(uploads.aborted).toBe(1)
    expect(rig.read.invocations).toHaveLength(0)
    expect(rig.record.factsOf(THREAD)).toEqual([])
  })

  it('records nothing when the file lands in the same moment as the pause', async () => {
    const uploads = new GatedUploads()
    const pause = new PauseSignal()
    const rig = filesRig({ uploads, script: [{ calls: [readCall('c1')] }] })

    const turn = say(rig, { pause })
    await ticks()
    uploads.arrive()
    pause.pause()

    expect((await turn).status).toBe(ETurnStatus.HandoffPaused)
    expect(rig.record.factsOf(THREAD)).toEqual([])
  })

  it('interrupts without a failure when the operator stops it', async () => {
    const uploads = new GatedUploads()
    const stop = new AbortController()
    const rig = filesRig({ uploads, script: [{ calls: [readCall('c1')] }] })

    const turn = say(rig, { signal: stop.signal })
    await ticks()
    stop.abort('operator')

    expect((await turn).status).toBe(ETurnStatus.Interrupted)
    expect(rig.read.invocations).toHaveLength(0)
  })
})

describe('the spans of a file placement', () => {
  it('records the copy and the wait of the tool call apart', async () => {
    const trace = new RecordingTracer()
    const uploads = new GatedUploads()
    const rig = filesRig({
      uploads,
      script: [{ calls: [readCall('c1')] }, { text: 'done' }],
      overrides: { trace },
    })

    const turn = say(rig)
    await ticks()
    uploads.arrive()
    await turn

    const named = (name: ESpan) => trace.spans.filter((span) => span.name === name)
    expect(named(ESpan.UploadsPlace).map((span) => span.fields.fetched)).toEqual([1])
    expect(named(ESpan.UploadsWait).map((span) => span.fields.files)).toEqual([1])
  })
})
