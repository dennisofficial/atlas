import { describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  EMessageOrigin,
  toRunId,
  toThreadId,
  type Attachment,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { RemoteCalls } from '../../../calls/remote-calls'
import type { HostTimers } from '../../ports'
import { SessionRecord } from '../record-adapter'
import { storeTranscriptAttachments, type AttachmentCapture } from '../record-captures'
import { appendTo, openThread } from './resume-fixtures'
import { checkpointRowOf } from './spilled-fact-fixtures'

const SESSION = 'session-1'
const THREAD = toThreadId('thread-1')
const BASE = '/atlas/home'
const AT = '2026-12-01T12:00:00.000Z'

const timers: HostTimers = {
  now: () => Date.parse(AT),
  setTimeout: () => 0,
  clearTimeout: () => {},
  random: () => 0.5,
}

const expiringTimers: HostTimers = {
  ...timers,
  setTimeout: (handler: () => void) => {
    handler()
    return 0
  },
}

const attachmentOf = (source: string): Attachment => ({
  id: `media:${source}`,
  name: 'a.png',
  mediaType: 'image/png',
  size: 1,
  source,
  content: { store: 'media', hash: 'a'.repeat(64) },
})

const said = (text: string): RecordEventBody => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text }],
})

const remoteCallsOf = (): RemoteCalls =>
  new RemoteCalls({
    sessionId: SESSION,
    token: 'token',
    connector: async () => {
      throw new Error('the probe append never reaches the sandbox')
    },
    timers,
    onFenced: () => {},
  })

const openRecord = async (args: {
  captures?: AttachmentCapture | undefined
}): Promise<SessionRecord> => {
  const plane = new ControlPlane({ store: new InMemoryControlStore({ clock: () => AT }) })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 1 })
  return SessionRecord.open({
    plane,
    threadId: THREAD,
    epoch,
    timers,
    remoteCalls: remoteCallsOf(),
    daemonTools: new Set<string>(),
    nowIso: () => AT,
    ...(args.captures === undefined ? {} : { captures: args.captures }),
  })
}

type CaptureCall = { refs: readonly string[]; key: string; baseDirectory?: string | undefined }

const captureOf = (
  result: readonly Attachment[],
): { calls: CaptureCall[]; capture: AttachmentCapture } => {
  const calls: CaptureCall[] = []
  return {
    calls,
    capture: {
      baseDirectoryOf: () => BASE,
      capture: async ({ refs, key, baseDirectory }) => {
        calls.push({
          refs: refs.flatMap((ref) => (ref.path === undefined ? [] : [ref.path])),
          key,
          baseDirectory,
        })
        return result
      },
    },
  }
}

const storedIn = (capture: AttachmentCapture, body: RecordEventBody) =>
  storeTranscriptAttachments({ body, captures: capture, key: 'k', threadId: THREAD, timers })

describe('storeTranscriptAttachments', () => {
  it('adds captured attachments and leaves the prose alone', async () => {
    const { calls, capture } = captureOf([attachmentOf('./shot.png'), attachmentOf('notes.md')])
    const body = said('![shot](./shot.png) and [notes](notes.md)')
    const stored = await storeTranscriptAttachments({
      body,
      captures: capture,
      key: 'k',
      threadId: THREAD,
      timers,
    })

    expect(calls).toEqual([
      { refs: [`${BASE}/shot.png`, `${BASE}/notes.md`], key: 'k', baseDirectory: BASE },
    ])
    expect(stored.type === 'assistant-said' ? stored.parts : undefined).toEqual([
      { type: 'text', text: '![shot](./shot.png) and [notes](notes.md)' },
    ])
    expect(
      stored.type === 'assistant-said' ? stored.attachments?.map((one) => one.source) : [],
    ).toEqual(['./shot.png', 'notes.md'])
  })

  it('captures a sandbox alias image by its absolute sandbox path', async () => {
    const { calls, capture } = captureOf([
      attachmentOf('sandbox:/atlas/home/context/artifacts/choose.png'),
    ])
    const body = said('![choose](sandbox:/atlas/home/context/artifacts/choose.png)')
    const stored = await storeTranscriptAttachments({
      body,
      captures: capture,
      key: 'k',
      threadId: THREAD,
      timers,
    })

    expect(calls).toEqual([
      {
        refs: ['/atlas/home/context/artifacts/choose.png'],
        key: 'k',
        baseDirectory: BASE,
      },
    ])
    expect(
      stored.type === 'assistant-said' ? stored.attachments?.map((one) => one.source) : [],
    ).toEqual(['sandbox:/atlas/home/context/artifacts/choose.png'])
  })

  it('does not capture a destination that already has an attachment', async () => {
    const { capture } = captureOf([attachmentOf('shot.png')])
    const body: RecordEventBody = {
      type: 'assistant-said',
      parts: [{ type: 'text', text: '![shot](shot.png)' }],
      attachments: [attachmentOf('shot.png')],
    }
    const stored = await storeTranscriptAttachments({
      body,
      captures: capture,
      key: 'k',
      threadId: THREAD,
      timers,
    })
    expect(stored).toBe(body)
  })

  it('keeps the body when the capture fails', async () => {
    const body = said('![shot](shot.png)')
    const stored = await storeTranscriptAttachments({
      body,
      captures: {
        baseDirectoryOf: () => BASE,
        capture: async () => {
          throw new Error('blob is down')
        },
      },
      key: 'k',
      threadId: THREAD,
      timers,
    })
    expect(stored).toBe(body)
  })

  it('stops waiting on a capture that outlasts its deadline', async () => {
    const body = said('![shot](shot.png)')
    const stored = await storeTranscriptAttachments({
      body,
      captures: { baseDirectoryOf: () => BASE, capture: () => new Promise(() => undefined) },
      key: 'k',
      threadId: THREAD,
      timers: expiringTimers,
    })
    expect(stored).toBe(body)
  })

  it('captures a message only when this pod owns the files it names', async () => {
    const { calls, capture } = captureOf([attachmentOf('shot.png')])
    const peer: RecordEventBody = {
      type: 'user-said',
      text: '![shot](shot.png)',
      sender: { session: 'session-2' },
      via: EMessageOrigin.PeerAgent,
    }
    const routine: RecordEventBody = {
      type: 'user-said',
      text: '![shot](shot.png)',
      via: EMessageOrigin.Routine,
    }
    for (const body of [peer, routine]) expect(await storedIn(capture, body)).toBe(body)
    expect(calls).toEqual([])

    await storedIn(capture, {
      type: 'user-said',
      text: '![shot](shot.png)',
      via: EMessageOrigin.ParentAgent,
    })
    expect(calls).toEqual([{ refs: [`${BASE}/shot.png`], key: 'k', baseDirectory: BASE }])
  })

  it('leaves bodies with nothing to capture alone', async () => {
    const { calls, capture } = captureOf([attachmentOf('shot.png')])
    const body = said('no references here')
    expect(
      await storeTranscriptAttachments({
        body,
        captures: capture,
        key: 'k',
        threadId: THREAD,
        timers,
      }),
    ).toBe(body)
    expect(calls).toEqual([])
  })
})

describe('SessionRecord captures', () => {
  it('captures at each append with a key that names the event position', async () => {
    const { calls, capture } = captureOf([attachmentOf('shot.png')])
    const record = await openRecord({ captures: capture })
    const body = said('![shot](shot.png)')

    await record.append({ threadId: THREAD, runId: toRunId('run-1'), drafts: [body] })
    await record.append({ threadId: THREAD, runId: toRunId('run-1'), drafts: [body] })

    expect(calls.map((call) => call.key)).toEqual([`${THREAD}:1`, `${THREAD}:2`])
    const events = record.eventCache().windowEvents()
    expect(
      events.map((event) =>
        event.type === 'assistant-said' ? event.attachments?.map((one) => one.name) : undefined,
      ),
    ).toEqual([['a.png'], ['a.png']])
  })

  it('resolves relative references against the directory this record entered', async () => {
    const { calls, capture } = captureOf([attachmentOf('shot.png')])
    const record = await openRecord({ captures: capture })

    await record.append({
      threadId: THREAD,
      runId: toRunId('run-1'),
      drafts: [{ type: 'worktree-entered', path: '/work/child', branch: 'dennis/child' }],
    })
    await record.append({
      threadId: THREAD,
      runId: toRunId('run-1'),
      drafts: [said('![shot](shot.png)')],
    })

    expect(calls).toEqual([
      { refs: ['/work/child/shot.png'], key: `${THREAD}:2`, baseDirectory: '/work/child' },
    ])
  })

  it('keeps the entered worktree once the window no longer holds its event', async () => {
    const { plane, epoch } = await openThread()
    const appended = await appendTo({
      plane,
      epoch,
      bodies: [
        { type: 'worktree-entered', path: '/work/child', branch: 'dennis/child' },
        { type: 'user-said', text: 'go' },
      ],
    })
    await plane.writeCheckpoint(checkpointRowOf({ events: appended.events, atSeq: 2 }))
    const { calls, capture } = captureOf([attachmentOf('shot.png')])
    const record = await SessionRecord.open({
      plane,
      threadId: THREAD,
      epoch,
      timers,
      remoteCalls: remoteCallsOf(),
      daemonTools: new Set<string>(),
      nowIso: () => AT,
      captures: capture,
    })

    const window = record
      .eventCache()
      .loadedEvents()
      .map((event) => event.type)
    expect(window).not.toContain('worktree-entered')
    await record.append({
      threadId: THREAD,
      runId: toRunId('run-1'),
      drafts: [said('![shot](shot.png)')],
    })

    expect(calls).toEqual([
      { refs: ['/work/child/shot.png'], key: `${THREAD}:3`, baseDirectory: '/work/child' },
    ])
  })
})
