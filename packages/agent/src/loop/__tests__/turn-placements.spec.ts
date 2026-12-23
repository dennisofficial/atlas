import { describe, expect, it } from 'bun:test'

import {
  EUploadState,
  toCallId,
  toRunId,
  type SaidMediaFile,
  type SaidUpload,
  type ThreadId,
  type UploadPlacement,
} from '@dltech/atlas-core'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'

import { THREAD, rigOf, sayDraft, type Rig } from '../../__tests__/exit-fixture'
import { FakeTool, type ScriptedModelStep } from '../../testing'
import { SaidUploadsPort } from '../../uploads/said-uploads.port'
import { PauseSignal } from '../pause-signal'
import type { TurnDeps } from '../turn-deps'
import { ETurnStatus } from '../turn-outcome'

const UPLOAD_ID = '0b9f3c1e-5d2a-4c8e-9a41-7e6d2f8b1a30'
const PLACED = `/atlas/home/uploads/${UPLOAD_ID}/a.sh`
const READY: UploadPlacement = { state: EUploadState.Ready, path: PLACED }

const UPLOAD: SaidUpload = {
  uploadId: UPLOAD_ID,
  pathname: `composer-uploads/user-1/${UPLOAD_ID}/a.sh`,
  name: 'a.sh',
  size: 5,
  mediaType: 'text/x-shellscript',
}

type Files = {
  uploads: readonly SaidUpload[]
  mediaFiles?: readonly SaidMediaFile[] | undefined
}

class GatedUploads extends SaidUploadsPort {
  calls = 0
  aborted = 0
  private readonly gate = Promise.withResolvers<UploadPlacement>()

  constructor(private readonly args: { namesPaths: boolean } = { namesPaths: true }) {
    super()
  }

  arrive(placement: UploadPlacement = READY): void {
    this.gate.resolve(placement)
  }

  fail(error: Error): void {
    this.gate.reject(error)
  }

  override expectedPlacements(files: Files): ReadonlyMap<string, UploadPlacement> {
    if (!this.args.namesPaths) return new Map()
    return new Map(files.uploads.map((upload) => [upload.uploadId, READY]))
  }

  async place(
    args: Files & { threadId: ThreadId; signal?: AbortSignal | undefined },
  ): Promise<ReadonlyMap<string, UploadPlacement>> {
    this.calls += 1
    const stopped = Promise.withResolvers<never>()
    args.signal?.addEventListener('abort', () => {
      this.aborted += 1
      stopped.reject(new Error('cancelled'))
    })
    const placement = await Promise.race([this.gate.promise, stopped.promise])
    return new Map(args.uploads.map((upload) => [upload.uploadId, placement]))
  }
}

const ticks = async (): Promise<void> => {
  for (let turn = 0; turn < 50; turn += 1) await Promise.resolve()
  await Bun.sleep(5)
}

const readCall = (callId: string) => ({ callId, name: 'read', input: {} })

const filesRig = (args: {
  uploads: SaidUploadsPort
  script: readonly ScriptedModelStep[]
  overrides?: Partial<TurnDeps>
}): Rig & { read: FakeTool } => {
  const read = new FakeTool('read', 'contents')
  const rig = rigOf({
    script: args.script,
    tools: [read],
    overrides: { uploads: args.uploads, ...args.overrides },
  })
  return { ...rig, read }
}

const say = (rig: Rig, extra: { signal?: AbortSignal; pause?: PauseSignal } = {}) =>
  rig.runner.say({ threadId: THREAD, text: 'run a.sh', uploads: [UPLOAD], ...extra })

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
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
  })

  it('is recorded before the turn ends when no tool ran', async () => {
    const uploads = new GatedUploads()
    const rig = filesRig({ uploads, script: [{ text: 'got it' }] })

    let ended = false
    const turn = say(rig).then((outcome) => {
      ended = true
      return outcome
    })
    await ticks()
    expect(ended).toBe(false)
    uploads.arrive()
    await turn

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

  it('is placed by the next host before the pending tool call runs', async () => {
    const uploads = new GatedUploads()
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

    const turn = rig.runner.resume({ threadId: THREAD })
    await ticks()
    expect(uploads.calls).toBe(1)
    expect(rig.read.invocations).toHaveLength(0)

    uploads.arrive()
    await turn
    expect(rig.read.invocations).toHaveLength(1)
    expect(rig.record.factsOf(THREAD)).toHaveLength(1)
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
