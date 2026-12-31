import { describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  chainEvents,
  toRunId,
  toThreadId,
  type Attachment,
  type LogHead,
  type RecordEvent,
  type SourceCapture,
} from '@dltech/atlas-core'
import type { PodCrew } from '@dltech/atlas-plugin-sdk'

import type { HeldSessionDeps } from '../held-session-deps'
import { pluginPodContextOf } from '../plugin-pod'
import type { HostTimers, SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'
import type { AttachmentCapture } from '../record/record-captures'
import { fakeEventCache } from './fake-event-cache'

const SESSION = 'session-1'
const THREAD = toThreadId('thread-1')
const AT = '2026-12-01T12:00:00.000Z'
const NO_HEAD = { seq: 0, hash: '' } as LogHead

const timers: HostTimers = {
  now: () => Date.parse(AT),
  setTimeout: () => 0,
  clearTimeout: () => {},
  random: () => 0.5,
}

const crew: PodCrew = {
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
  report: async () => {
    throw new Error('this rig reports nothing')
  },
}

const workspaceOf = () => {
  const root = mkdtempSync(join(tmpdir(), 'atlas-captures-'))
  const launch = join(root, 'launch')
  const worktree = join(root, 'worktree')
  mkdirSync(launch, { recursive: true })
  mkdirSync(worktree, { recursive: true })
  writeFileSync(join(launch, 'report.md'), 'the launch report')
  writeFileSync(join(worktree, 'report.md'), 'the worktree report')
  return { launch, worktree }
}

const harnessOf = (workspace: { launch: string; worktree: string }) => {
  const events: RecordEvent[] = []
  const asked: SourceCapture[][] = []
  const bases: (string | undefined)[] = []
  const sent: { attachments?: readonly Attachment[] | undefined }[] = []
  const captureOf = (refs: readonly SourceCapture[]): readonly Attachment[] =>
    refs.flatMap((ref) =>
      ref.path === undefined
        ? []
        : [
            {
              id: ref.path,
              name: readFileSync(ref.path, 'utf8'),
              mediaType: 'text/markdown',
              size: 1,
              source: ref.destination,
              reference: true as const,
              content: { store: 'inline' as const, data: '' },
            },
          ],
    )
  const captures: AttachmentCapture = {
    baseDirectoryOf: () => workspace.launch,
    capture: async ({ refs, baseDirectory }) => {
      asked.push([...refs])
      bases.push(baseDirectory)
      return captureOf(refs)
    },
  }
  const runtime = {
    launchDirectory: workspace.launch,
    captures,
    remoteCalls: { bootId: () => 'boot-1' },
  } as unknown as SessionRuntime
  const deps = {
    sessionId: SESSION,
    ids: { nextRunId: () => toRunId('run-1') },
    timers,
    plane: {
      messagePeer: async (params: { attachments?: readonly Attachment[] | undefined }) => {
        sent.push({ attachments: params.attachments })
        return { inboxId: 1, title: 'peer' }
      },
    },
  } as unknown as HeldSessionDeps
  const record = {
    eventCache: () => fakeEventCache({ events: () => events, threadId: THREAD }),
  } as unknown as SessionRecord
  const context = () =>
    pluginPodContextOf({
      deps,
      runtime,
      record,
      threadId: THREAD,
      signal: new AbortController().signal,
      crew,
    })
  const enter = (path: string) => {
    events.push(
      ...chainEvents({
        threadId: THREAD,
        runId: toRunId('run-1'),
        epoch: 1,
        at: AT,
        bodies: [{ type: 'worktree-entered', path, branch: 'dennis/other' }],
        from: NO_HEAD,
      }),
    )
  }
  return { context, enter, asked, bases, sent }
}

describe('send_message captures of a plugin pod', () => {
  it('reads the file of the worktree the record entered after the context was built', async () => {
    const workspace = workspaceOf()
    const harness = harnessOf(workspace)
    const ctx = harness.context()

    harness.enter(workspace.worktree)
    await ctx.messages.send({ to: 'session-2', text: '[report](report.md)' })

    expect(harness.bases).toEqual([workspace.worktree])
    expect(harness.asked.map((refs) => refs[0]?.path)).toEqual([
      join(workspace.worktree, 'report.md'),
    ])
    expect(harness.sent[0]?.attachments?.map((one) => one.name)).toEqual(['the worktree report'])
  })
})
