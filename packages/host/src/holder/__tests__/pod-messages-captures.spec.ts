import { describe, expect, it } from 'bun:test'

import type { ControlPlane } from '@dltech/atlas-control'
import {
  toThreadId,
  type Attachment,
  type SaidUpload,
  type SourceCapture,
} from '@dltech/atlas-core'
import type { PodCrew } from '@dltech/atlas-plugin-sdk'

import type { HostTimers } from '../ports'
import { podMessagesOf, type PodMessagesSource } from '../pod-messages'
import type { AttachmentCapture } from '../record/record-captures'

const SESSION = 'session-1'
const THREAD = toThreadId('thread-1')
const AT = '2026-12-01T12:00:00.000Z'

const timers: HostTimers = {
  now: () => Date.parse(AT),
  setTimeout: () => 0,
  clearTimeout: () => {},
  random: () => 0.5,
}

const attachmentOf = (source: string, hash: string): Attachment => ({
  id: `media:${hash}`,
  name: 'shot.png',
  mediaType: 'image/png',
  size: 4,
  source,
  reference: true,
  content: { store: 'media', hash },
})

type SentCall = { text: string; attachments?: readonly Attachment[] | undefined }

const crewOf = (reported: SentCall[]): PodCrew => ({
  spawn: async () => {
    throw new Error('this rig spawns nothing')
  },
  say: async () => undefined,
  stop: async () => {
    throw new Error('this rig stops nothing')
  },
  resume: async () => {
    throw new Error('this rig resumes nothing')
  },
  setModel: async () => false,
  list: () => [],
  report: async (said) => {
    reported.push({ text: said.text, attachments: said.attachments })
    return { ...said, snapshot: undefined } as never
  },
})

const planeOf = (calls: SentCall[]) =>
  ({
    messagePeer: async (params) => {
      calls.push({ text: params.text, attachments: params.attachments })
      return { inboxId: 1, title: 'peer' }
    },
    reportToSpawner: async (params) => {
      calls.push({ text: params.text, attachments: params.attachments })
      return { inboxId: 1 }
    },
  }) satisfies Pick<ControlPlane, 'messagePeer' | 'reportToSpawner'>

const rigOf = (args: {
  captured: readonly Attachment[]
  uploads?: readonly SaidUpload[]
  baseDirectoryOf?: () => string | undefined
}) => {
  const asked: SourceCapture[][] = []
  const bases: (string | undefined)[] = []
  const keys: string[] = []
  const planeCalls: SentCall[] = []
  const reported: SentCall[] = []
  const captures: AttachmentCapture = {
    baseDirectoryOf: () => '/work/sender',
    capture: async ({ refs, key, baseDirectory }) => {
      asked.push([...refs])
      bases.push(baseDirectory)
      keys.push(key)
      return args.captured
    },
  }
  const source: PodMessagesSource = {
    sessionId: SESSION,
    crew: crewOf(reported),
    plane: planeOf(planeCalls),
    captures,
    captureThreadId: THREAD,
    baseDirectoryOf: args.baseDirectoryOf ?? (() => '/work/sender'),
    timers,
    step: async () => ({ key: 'messages.send.1', replayed: false }),
    ...(args.uploads === undefined ? {} : { uploadMessageFiles: async () => args.uploads ?? [] }),
  }
  return { messages: podMessagesOf(source), asked, bases, keys, planeCalls, reported }
}

describe('send_message source capture', () => {
  it('captures a Markdown image in the sender pod without a files argument', async () => {
    const rig = rigOf({ captured: [attachmentOf('./shot.png', 'a'.repeat(64))] })

    await rig.messages.send({ to: 'session-2', text: '![shot](./shot.png) done' })

    expect(rig.asked).toEqual([[expect.objectContaining({ destination: './shot.png' })]])
    expect(rig.planeCalls[0]?.attachments).toEqual([attachmentOf('./shot.png', 'a'.repeat(64))])
  })

  it('reuses the send step key for a retried capture', async () => {
    const rig = rigOf({ captured: [attachmentOf('./shot.png', 'b'.repeat(64))] })

    await rig.messages.send({ to: 'parent', text: '![shot](./shot.png) done' })
    await rig.messages.send({ to: 'parent', text: '![shot](./shot.png) done' })

    expect(rig.keys).toEqual([
      `${THREAD}:messages.send:messages.send.1`,
      `${THREAD}:messages.send:messages.send.1`,
    ])
    expect(rig.planeCalls[0]?.attachments).toEqual([attachmentOf('./shot.png', 'b'.repeat(64))])
  })

  it('resolves the source directory at each send, not once at setup', async () => {
    let directory = '/work/first'
    const rig = rigOf({ captured: [], baseDirectoryOf: () => directory })

    await rig.messages.send({ to: 'session-2', text: '[report](report.md)' })
    directory = '/work/second'
    await rig.messages.send({ to: 'session-2', text: '[report](report.md)' })

    expect(rig.bases).toEqual(['/work/first', '/work/second'])
    expect(rig.asked.map((refs) => refs[0]?.path)).toEqual([
      '/work/first/report.md',
      '/work/second/report.md',
    ])
  })

  it('merges explicit uploads with captured references and drops a duplicate source', async () => {
    const uploaded: SaidUpload = {
      uploadId: '1',
      pathname: 'uploads/1',
      name: 'shot.png',
      size: 4,
      mediaType: 'image/png',
      source: './shot.png',
    }
    const captured = attachmentOf('./shot.png', 'c'.repeat(64))
    const rig = rigOf({ captured: [captured], uploads: [uploaded] })

    await rig.messages.send({ to: 'session-2', text: '![shot](./shot.png)', files: ['./shot.png'] })

    expect(rig.planeCalls[0]?.attachments).toEqual([
      {
        id: '1',
        name: 'shot.png',
        mediaType: 'image/png',
        size: 4,
        source: './shot.png',
        content: { store: 'upload', uploadId: '1', pathname: 'uploads/1' },
      },
    ])
  })
})
