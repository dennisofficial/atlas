import { describe, expect, it } from 'bun:test'

import type { SpawnItem, ToolCall, ToolRun, TranscriptEntry } from '@dltech/atlas-client/transcript'
import { EAuthor, EEntryKind, spawnDockOf } from '@dltech/atlas-client/transcript'
import {
  EAgentStatus,
  EAttachmentStore,
  EOomScope,
  recordEventSchema,
  type Attachment,
  type RecordEvent,
} from '@dltech/atlas-core'

import { EMessageAuthor, ENoticeTone, ERowKind, rowsOf, senderLabelOf } from '../rows'
import { groupedSpawnRowsOf } from '../spawn-groups'
import { sampleEntryOf } from './entry-samples'

const commanded = (key: string, text: string, name: string): TranscriptEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key,
  text,
  said: [text],
  steer: false,
  skills: [],
  files: [],
  attachments: [],
  command: { name, argumentText: text.slice(name.length + 2), text },
})

const said = (key: string, text: string): TranscriptEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key,
  text,
  said: [text],
  steer: false,
  skills: [],
  files: [],
  attachments: [],
})

const reply = (key: string, text: string, streaming = false): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text,
  streaming,
  interrupted: false,
  muted: false,
})

const thought = (key: string, text: string, streaming = false): TranscriptEntry => ({
  kind: EEntryKind.ModelThought,
  author: EAuthor.Model,
  key,
  text,
  streaming,
  heldOpen: false,
  interrupted: false,
})

const run = (key: string): ToolRun => ({
  key,
  openedBy: 'call_1' as ToolRun['openedBy'],
  calls: [
    {
      callId: 'call_1' as ToolRun['calls'][number]['callId'],
      name: 'read',
      input: { path: 'a.ts' },
      output: 'ok',
      modelText: '',
      state: 'ok' as ToolRun['calls'][number]['state'],
      note: null,
      at: '2026-11-08T20:00:00.000Z',
      settledAt: '2026-11-08T20:00:02.000Z',
      attachments: [],
    },
  ],
})

const tools = (key: string, toolRun: ToolRun, streaming = false): TranscriptEntry => ({
  kind: EEntryKind.ToolsRan,
  author: EAuthor.Model,
  key,
  text: 'Read a.ts',
  streaming,
  interrupted: false,
  run: toolRun,
})

const turnEnded = (key: string, durationMs: number): TranscriptEntry => ({
  kind: EEntryKind.TurnEnded,
  author: EAuthor.Model,
  key,
  text: '',
  durationMs,
  outputTokens: 12,
  endedAt: '2026-11-08T20:00:09.000Z',
  interrupted: false,
})

const rowsNow = (entries: TranscriptEntry[], working = false) => rowsOf({ entries, working })

describe('rowsOf', () => {
  it('keeps a user message and the reply in order', () => {
    const rows = rowsNow([said('u1', 'hello'), reply('m1', 'hi there')])
    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Message, ERowKind.Message])
    expect(rows[0]).toMatchObject({ author: EMessageAuthor.You, text: 'hello' })
    expect(rows[1]).toMatchObject({ author: EMessageAuthor.Atlas, text: 'hi there' })
  })

  it('marks an operator input and a settled operator request so a fold can open Continued', () => {
    const input = rowsNow([sampleEntryOf[EEntryKind.OperatorInput]])
    const request = rowsNow([
      { ...sampleEntryOf[EEntryKind.OperatorRequest], state: 'delivered' as const },
    ])
    expect(input[0]).toMatchObject({ kind: ERowKind.Notice, request: true })
    expect(request[0]).toMatchObject({ kind: ERowKind.Notice, request: true })
  })

  it('keeps a message from another session as agent speech with its sender', () => {
    const agent: TranscriptEntry = {
      kind: EEntryKind.AgentSaid,
      author: EAuthor.Model,
      key: 'a1',
      text: 'from the laptop',
      sender: 'session ses_peer',
      senderSessionId: 'ses_peer',
      attachments: [],
    }
    const rows = rowsNow([said('u1', 'hello'), agent])
    expect(rows).toHaveLength(2)
    const peer = rows[1]
    expect(peer).toMatchObject({ kind: ERowKind.Message, author: EMessageAuthor.Atlas })
    if (peer?.kind !== ERowKind.Message) return
    expect(peer.text).toBe('from the laptop')
    expect(senderLabelOf({ row: peer, sessionNameOf: () => 'Laptop' })).toBe('From Laptop')
    expect(senderLabelOf({ row: peer })).toBe('From another session')
  })

  it('collapses a sub-agent report into one notice that keeps the full body', () => {
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentReported],
        key: 'r1',
        agentType: 'explore',
        report: 'found two parsers',
        caption: 'From explore (map the parser)',
      },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      id: 'r1',
      title: 'A sub-agent reported',
      body: 'found two parsers',
      tone: ENoticeTone.Ok,
      report: true,
    })
  })

  it('leaves a plain notice unmarked as a sub-agent report', () => {
    const rows = rowsNow([sampleEntryOf[EEntryKind.SandboxNotice]])
    expect(rows[0]).toMatchObject({ kind: ERowKind.Notice })
    expect(rows[0]).not.toHaveProperty('report')
  })

  it('collapses a successful sub-agent ending into one notice that keeps the full body', () => {
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentEnded],
        agentType: 'builder',
        report: 'all done',
      },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      title: 'A sub-agent ended',
      body: 'all done',
      tone: ENoticeTone.Ok,
    })
  })

  it('carries the files a sub-agent changed onto its notice', () => {
    const files = { count: 2, added: 30, removed: 4 }
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentEnded],
        agentType: 'builder',
        report: 'all done',
        files,
      },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: ERowKind.Notice, body: 'all done', files })
  })

  it('leaves the files off a notice whose entry changed none', () => {
    const rows = rowsNow([
      { ...sampleEntryOf[EEntryKind.AgentEnded], agentType: 'builder', report: 'all done' },
    ])
    expect(rows[0]).not.toHaveProperty('files')
  })

  it('keeps a teammate report as an inbound message with its caption', () => {
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentReported],
        key: 'r1',
        agentType: 'teammate',
        report: 'found two parsers',
        caption: 'From Teammate title',
      },
    ])
    expect(rows).toHaveLength(1)
    const row = rows[0]
    expect(row).toMatchObject({
      kind: ERowKind.Message,
      id: 'r1',
      author: EMessageAuthor.Atlas,
      text: 'found two parsers',
      report: true,
      streaming: false,
      steer: false,
      attachments: [],
      caption: 'From Teammate title',
    })
    if (row?.kind !== ERowKind.Message) return
    expect(senderLabelOf({ row })).toBe('From Teammate title')
  })

  it('keeps a successful teammate ending as an inbound message', () => {
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentEnded],
        agentType: 'teammate',
        report: 'all done',
        caption: 'From Teammate title',
      },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Message,
      text: 'all done',
      report: true,
      caption: 'From Teammate title',
    })
  })

  it('keeps the attachments a sub-agent ending captured on its notice', () => {
    const shot: Attachment = {
      id: 'image-1',
      name: 'shot.png',
      mediaType: 'image/png',
      size: 3,
      source: '/tmp/shot.png',
      content: { store: EAttachmentStore.Upload, uploadId: 'up-1', pathname: 'uploads/up-1' },
    }
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentEnded],
        agentType: 'builder',
        report: 'all done',
        attachments: [shot],
      },
    ])
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      title: 'A sub-agent ended',
      body: 'all done',
      attachments: [shot],
    })
  })

  it('keeps the attachments a teammate ending captured on its message', () => {
    const shot: Attachment = {
      id: 'image-1',
      name: 'shot.png',
      mediaType: 'image/png',
      size: 3,
      source: '/tmp/shot.png',
      content: { store: EAttachmentStore.Upload, uploadId: 'up-1', pathname: 'uploads/up-1' },
    }
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentEnded],
        agentType: 'teammate',
        report: 'all done',
        caption: 'From Teammate title',
        attachments: [shot],
      },
    ])
    expect(rows[0]).toMatchObject({ kind: ERowKind.Message, attachments: [shot] })
  })

  it('keeps a failed sub-agent ending and an empty one as notices', () => {
    const failed = rowsNow([
      { ...sampleEntryOf[EEntryKind.AgentEnded], report: 'boom', failed: true },
    ])
    expect(failed[0]).toMatchObject({ kind: ERowKind.Notice, tone: ENoticeTone.Failed })
    const empty = rowsNow([{ ...sampleEntryOf[EEntryKind.AgentEnded], report: '  ' }])
    expect(empty[0]?.kind).toBe(ERowKind.Notice)
  })

  it('marks a consumed command row with the exact line the operator typed', () => {
    const rows = rowsNow([commanded('u1', '/rename bench', 'rename')])
    expect(rows[0]?.kind).toBe(ERowKind.Message)
    if (rows[0]?.kind !== ERowKind.Message) return
    expect(rows[0].command).toEqual({ text: '/rename bench', name: 'rename' })
    expect(rows[0].text).toBe('/rename bench')
  })

  it('leaves an ordinary message row without a command', () => {
    const rows = rowsNow([said('u1', 'hello')])
    expect(rows[0]?.kind === ERowKind.Message ? rows[0].command : 'set').toBeUndefined()
  })

  it('carries stopped on a reply and a thought, and marks an agent message as a report', () => {
    const stoppedReply: TranscriptEntry = {
      ...reply('m1', 'cut off'),
      stopped: true,
    } as TranscriptEntry
    const stoppedThought: TranscriptEntry = {
      ...thought('t1', 'hm'),
      stopped: true,
    } as TranscriptEntry
    const agent: TranscriptEntry = {
      kind: EEntryKind.AgentSaid,
      author: EAuthor.Model,
      key: 'a1',
      text: 'report',
      sender: 'parent',
      senderSessionId: null,
      attachments: [],
    } as TranscriptEntry
    const rows = rowsNow([stoppedThought, stoppedReply, reply('m2', 'fine'), agent])
    expect(rows[0]).toMatchObject({ kind: ERowKind.Work, items: [{ stopped: true }] })
    expect(rows[1]).toMatchObject({ id: 'm1', stopped: true })
    expect(rows[2]).not.toHaveProperty('stopped')
    expect(rows[3]).toMatchObject({ id: 'a1', report: true })
  })

  it('drops a muted or empty reply', () => {
    const muted: TranscriptEntry = {
      kind: EEntryKind.ModelSaid,
      author: EAuthor.Model,
      key: 'm1',
      text: '   ',
      streaming: false,
      interrupted: false,
      muted: true,
    }
    const rows = rowsNow([said('u1', 'hello'), muted, reply('m2', 'answer')])
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({ text: 'answer' })
  })

  it('folds thoughts and tool runs into one work row and reads its duration', () => {
    const rows = rowsNow([
      said('u1', 'read the file'),
      thought('t1', 'I should read a.ts'),
      tools('r1', run('run-1')),
      turnEnded('end', 9000),
      reply('m1', 'done'),
    ])
    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Message, ERowKind.Work, ERowKind.Message])
    const work = rows[1]
    expect(work?.kind).toBe(ERowKind.Work)
    if (work?.kind !== ERowKind.Work) return
    expect(work.items).toHaveLength(2)
    expect(work.summary).toEqual({ actions: 'Read 1 file', failures: 0, live: null })
    expect(work.durationMs).toBe(9000)
    expect(work.running).toBe(false)
  })

  it('shows a work row as running while its call is unsettled', () => {
    const rows = rowsNow([said('u1', 'go'), tools('r1', run('run-1'), true)], true)
    const work = rows[1]
    expect(work?.kind).toBe(ERowKind.Work)
    if (work?.kind !== ERowKind.Work) return
    expect(work.running).toBe(true)
  })

  it('turns a failed sandbox notice into an attention row with its body', () => {
    const rows = rowsNow([
      {
        kind: EEntryKind.SandboxNotice,
        author: EAuthor.Model,
        key: 'boot',
        text: 'The sandbox failed to boot\n\nno image',
        failed: true,
      },
    ])
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      title: 'The sandbox failed to boot',
      body: 'no image',
      tone: ENoticeTone.Attention,
    })
  })

  it('turns a pod out-of-memory record into a failed notice row', () => {
    const text =
      "Pod ran out of memory: the kernel killed `turbo run` (commands may use 2.3 GB of the pod's 4 GB)"
    const rows = rowsNow([
      {
        kind: EEntryKind.PodOom,
        author: EAuthor.Model,
        key: 'oom',
        text,
        command: 'bunx turbo run typecheck',
        kills: [
          {
            scope: EOomScope.Command,
            command: 'bunx turbo run typecheck',
            processes: 12,
            memory: { commandLimitBytes: 2.3 * 1024 ** 3, podBytes: 4 * 1024 ** 3 },
          },
        ],
      },
    ])
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      title: text,
      body: 'bunx turbo run typecheck',
      tone: ENoticeTone.Failed,
    })
  })

  it('turns a model fallback into an attention row with its reason', () => {
    const rows = rowsNow([
      {
        kind: EEntryKind.ModelFellBack,
        author: EAuthor.Model,
        key: 'f1',
        text: 'builder is running on Claude Opus 5',
        content: "GPT-5 can't run because OpenAI isn't connected.",
      },
    ])
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      title: 'builder is running on Claude Opus 5',
      body: "GPT-5 can't run because OpenAI isn't connected.",
      tone: ENoticeTone.Attention,
    })
  })

  it('turns a system notice into quiet copy behind a prefix', () => {
    const rows = rowsNow([
      {
        kind: EEntryKind.SystemNotice,
        author: EAuthor.Model,
        key: 'n1',
        text: 'the model changed',
        content: 'opus',
      },
    ])
    expect(rows[0]).toMatchObject({
      title: 'Atlas noticed — the model changed',
      body: 'opus',
      tone: ENoticeTone.Quiet,
    })
  })

  it('keeps attachments on a user message that carried only a file', () => {
    const withFile: TranscriptEntry = {
      kind: EEntryKind.OperatorSaid,
      author: EAuthor.Operator,
      key: 'u1',
      text: '',
      said: [],
      steer: false,
      skills: [],
      files: [],
      attachments: [
        {
          id: 'u',
          name: 'shot.png',
          mediaType: 'image/png',
          size: 10,
          content: { store: 'upload' as const, uploadId: 'up_1', pathname: 'shot.png' },
        },
      ],
    }
    const rows = rowsNow([withFile])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: ERowKind.Message, author: EMessageAuthor.You })
  })

  it('stamps messages and notices with the time the event arrived', () => {
    const entries = [said('u1', 'hello'), reply('m1#0', 'hi there')]
    const rows = rowsOf({
      entries,
      working: false,
      atOf: (id) =>
        new Map([
          ['u1', '2026-11-08T20:00:00.000Z'],
          ['m1', '2026-11-08T20:00:05.000Z'],
        ]).get(id),
    })
    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Message, ERowKind.Message])
    expect(rows.map((row) => (row.kind === ERowKind.Message ? row.at : undefined))).toEqual([
      '2026-11-08T20:00:00.000Z',
      '2026-11-08T20:00:05.000Z',
    ])
  })
})

const log: Attachment = {
  id: 'up_1',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 24,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'a/build.log' },
}

describe('a message an agent sent with files', () => {
  it('carries the files on the agent message row', () => {
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentSaid],
        key: 'a1',
        text: 'the failing log',
        attachments: [log],
      },
    ])

    expect(rows).toMatchObject([
      {
        kind: ERowKind.Message,
        author: EMessageAuthor.Atlas,
        attachments: [{ name: 'build.log' }],
      },
    ])
  })

  it('keeps a message that carries only files', () => {
    const rows = rowsNow([
      { ...sampleEntryOf[EEntryKind.AgentSaid], key: 'a1', text: '', attachments: [log] },
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: ERowKind.Message, text: '', attachments: [log] })
  })

  it('carries the files on a sub-agent report', () => {
    const rows = rowsNow([
      {
        ...sampleEntryOf[EEntryKind.AgentReported],
        key: 'r1',
        report: 'found it',
        attachments: [log],
      },
    ])

    expect(rows).toMatchObject([
      {
        kind: ERowKind.Notice,
        title: 'A sub-agent reported',
        body: 'found it',
        attachments: [log],
      },
    ])
  })

  it('keeps a report that carries only files', () => {
    const rows = rowsNow([
      { ...sampleEntryOf[EEntryKind.AgentReported], key: 'r1', report: '', attachments: [log] },
    ])

    expect(rows).toMatchObject([{ kind: ERowKind.Notice, body: '', attachments: [log] }])
  })
})

const refReply = (
  key: string,
  text: string,
  attachments: readonly Attachment[] = [],
  muted = false,
): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text,
  streaming: false,
  interrupted: false,
  muted,
  ...(attachments.length === 0 ? {} : { attachments }),
})

describe('a reply that carries captured references', () => {
  it('carries the attachments on the reply row', () => {
    const rows = rowsNow([refReply('m1', 'see the build log', [log])])
    expect(rows).toMatchObject([
      { kind: ERowKind.Message, author: EMessageAuthor.Atlas, text: 'see the build log' },
    ])
    expect(rows[0]).toMatchObject({ attachments: [log] })
  })

  it('keeps a reply that carries only attachments', () => {
    const rows = rowsNow([refReply('m1', '   ', [log])])
    expect(rows).toMatchObject([
      { kind: ERowKind.Message, author: EMessageAuthor.Atlas, text: '   ', attachments: [log] },
    ])
  })

  it('still drops a blank reply without attachments', () => {
    expect(rowsNow([refReply('m1', '  ')])).toEqual([])
  })

  it('still drops a muted reply that carries attachments', () => {
    expect(rowsNow([refReply('m1', 'see the build log', [log], true)])).toEqual([])
  })
})

const toolCallOf = (args: {
  callId: string
  name: string
  input?: unknown
  output?: unknown
  at?: string
  image?: ToolCall['image']
}): ToolCall => ({
  callId: args.callId as ToolCall['callId'],
  name: args.name,
  input: args.input ?? {},
  output: args.output ?? {},
  modelText: '',
  state: 'ok' as ToolCall['state'],
  note: null,
  at: args.at ?? '2026-11-08T20:00:00.000Z',
  settledAt: '2026-11-08T20:00:02.000Z',
  attachments: [],
  image: args.image,
})

const runOf = (args: { key: string; calls: readonly ToolCall[] }): ToolRun => ({
  key: args.key,
  openedBy: args.calls[0]?.callId ?? ('call_1' as ToolRun['openedBy']),
  calls: args.calls,
})

const spawnCall = (output: unknown = {}) =>
  toolCallOf({
    callId: 'call_s',
    name: 'agent_spawn',
    input: { agentType: 'explore', intent: 'vault audit', brief: 'Audit the vault' },
    output,
  })

const spawnOf = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_spawn',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Running,
  at: '2026-11-08T20:00:03.000Z',
  ...extra,
})

describe('rowsOf for a sub-agent spawn', () => {
  it('keeps the agent_spawn call inside the work row instead of a spawn row', () => {
    const rows = rowsOf({
      entries: [
        said('u1', 'go'),
        tools('r1', runOf({ key: 'run-1', calls: [spawnCall({ agentId: 'thr_child' })] })),
      ],
      working: false,
      spawns: [spawnOf()],
      atOf: () => '2026-11-08T20:00:00.000Z',
    })
    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Message, ERowKind.Work])
    const work = rows[1]
    if (work?.kind !== ERowKind.Work) throw new Error('expected a work row')
    const item = work.items[0]
    if (item?.kind !== EEntryKind.ToolsRan) throw new Error('expected a tool run')
    expect(item.run.calls.map((call) => call.name)).toEqual(['agent_spawn'])
  })

  it('replaces a landed sub-agent ending with its settled spawn row and absorbs the notice', () => {
    const rows = rowsOf({
      entries: [
        said('u1', 'go'),
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-1',
          agentId: 'thr_child',
          agentType: 'explore',
          report: 'all done',
        },
      ],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'thr_child',
          status: EAgentStatus.Finished,
          endedAt: '2026-11-08T20:00:09.000Z',
        }),
      ],
      landedIds: new Set(['thr_child']),
      atOf: () => '2026-11-08T20:00:00.000Z',
    })
    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Message, ERowKind.Spawn])
    expect(rows[1]).toMatchObject({
      kind: ERowKind.Spawn,
      id: 'evt_spawn',
      agentId: 'thr_child',
      status: EAgentStatus.Finished,
    })
  })

  it('lands a sub-agent ending in the latest turn at its notice, ahead of the reply', () => {
    const rows = rowsOf({
      entries: [
        said('u1', 'go'),
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-1',
          agentId: 'thr_child',
          agentType: 'explore',
          report: 'all done',
        },
        said('a1', 'the report says done'),
      ],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'thr_child',
          status: EAgentStatus.Finished,
          endedAt: '2026-11-08T20:00:09.000Z',
        }),
      ],
      landedIds: new Set(['thr_child']),
      atOf: () => '2026-11-08T20:00:00.000Z',
    })
    expect(rows.map((row) => row.kind)).toEqual([
      ERowKind.Message,
      ERowKind.Spawn,
      ERowKind.Message,
    ])
    expect(rows[1]).toMatchObject({ kind: ERowKind.Spawn, agentId: 'thr_child' })
  })

  it('absorbs a docked sub-agent ending so only its dock row reports it', () => {
    const rows = rowsOf({
      entries: [
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-1',
          agentId: 'thr_child',
          agentType: 'explore',
          report: 'all done',
        },
      ],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'thr_child',
          status: EAgentStatus.Finished,
          endedAt: '2026-11-08T20:00:09.000Z',
        }),
      ],
      landedIds: new Set(),
    })
    expect(rows).toEqual([])
  })

  it('keeps a mid-run report of a still-running sub-agent', () => {
    const rows = rowsOf({
      entries: [
        {
          ...sampleEntryOf[EEntryKind.AgentReported],
          key: 'r1',
          agentId: 'thr_child',
          agentType: 'explore',
          report: 'half way',
        },
      ],
      working: false,
      spawns: [spawnOf({ agentId: 'thr_child' })],
      landedIds: new Set(),
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      title: 'A sub-agent reported',
      body: 'half way',
    })
  })

  it('keeps an ending as a notice when the sub-agent is not a known spawn', () => {
    const rows = rowsOf({
      entries: [
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-1',
          agentId: 'thr_unknown',
          agentType: 'explore',
          report: 'all done',
        },
      ],
      working: false,
      spawns: [],
      landedIds: new Set(),
    })
    expect(rows[0]?.kind).toBe(ERowKind.Notice)
  })

  it('inserts a landed sub-agent at its ending when no ending row exists', () => {
    const at = new Map([
      ['u1', '2026-11-08T20:00:00.000Z'],
      ['u2', '2026-11-08T20:00:06.000Z'],
    ])
    const rows = rowsOf({
      entries: [said('u1', 'go'), said('u2', 'again')],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'thr_child',
          status: EAgentStatus.Finished,
          endedAt: '2026-11-08T20:00:04.000Z',
        }),
      ],
      landedIds: new Set(['thr_child']),
      atOf: (id) => at.get(id),
    })
    expect(rows.map((row) => row.kind)).toEqual([
      ERowKind.Message,
      ERowKind.Spawn,
      ERowKind.Message,
    ])
    expect(rows[1]).toMatchObject({
      kind: ERowKind.Spawn,
      id: 'evt_spawn',
      agentId: 'thr_child',
      status: EAgentStatus.Finished,
    })
  })

  it('renders a landed sub-agent once when its ending row also exists', () => {
    const rows = rowsOf({
      entries: [
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-1',
          agentId: 'thr_child',
          agentType: 'explore',
          report: 'all done',
        },
      ],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'thr_child',
          status: EAgentStatus.Finished,
          endedAt: '2026-11-08T20:00:09.000Z',
        }),
      ],
      landedIds: new Set(['thr_child']),
    })
    expect(rows.filter((row) => row.kind === ERowKind.Spawn)).toHaveLength(1)
  })

  it('leaves a docked sub-agent without an ending row out of the log', () => {
    const rows = rowsOf({
      entries: [said('u1', 'go')],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'thr_child',
          status: EAgentStatus.Finished,
          endedAt: '2026-11-08T20:00:04.000Z',
        }),
      ],
      landedIds: new Set(),
    })
    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Message])
  })

  it('shows a teammate agent as a spawn row still', () => {
    const rows = rowsOf({
      entries: [
        tools(
          'r1',
          runOf({
            key: 'run-1',
            calls: [
              toolCallOf({
                callId: 'call_s',
                name: 'agent_spawn',
                input: {
                  agentType: 'teammate',
                  intent: 'Lexer rewrite',
                  brief: 'Rewrite the lexer',
                },
                output: { agentId: 'ses_teammate' },
              }),
            ],
          }),
        ),
      ],
      working: false,
      spawns: [
        spawnOf({
          id: 'evt_t',
          agentId: 'ses_teammate',
          agentType: 'teammate',
          intent: 'Lexer rewrite',
        }),
      ],
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: ERowKind.Spawn, agentType: 'teammate' })
  })

  it('lands a restarted sub-agent once at its latest ending and keeps the earlier ending as a notice', () => {
    const at = new Map([
      ['u1', '2026-11-08T20:00:00.000Z'],
      ['end-1', '2026-11-08T20:00:04.000Z'],
      ['end-2', '2026-11-08T20:00:09.000Z'],
    ])
    const rows = rowsOf({
      entries: [
        said('u1', 'go'),
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-1',
          agentId: 'thr_child',
          agentType: 'explore',
          report: 'first life done',
        },
        reply('m1', 'restarting it'),
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-2',
          agentId: 'thr_child',
          agentType: 'explore',
          report: 'restarted done',
        },
      ],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'thr_child',
          status: EAgentStatus.Finished,
          endedAt: '2026-11-08T20:00:09.000Z',
        }),
      ],
      landedIds: new Set(['thr_child']),
      atOf: (id) => at.get(id),
    })
    expect(rows.map((row) => row.kind)).toEqual([
      ERowKind.Message,
      ERowKind.Notice,
      ERowKind.Message,
      ERowKind.Spawn,
    ])
    const spawn = rows[3]
    expect(spawn).toMatchObject({ kind: ERowKind.Spawn, agentId: 'thr_child' })
  })

  it('keeps a failed teammate ending as its failure notice', () => {
    const rows = rowsOf({
      entries: [
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-t',
          agentId: 'ses_teammate',
          agentType: 'teammate',
          report: 'boom',
          failed: true,
        },
      ],
      working: false,
      spawns: [
        spawnOf({
          agentId: 'ses_teammate',
          agentType: 'teammate',
          status: EAgentStatus.Failed,
          endedAt: '2026-11-08T20:00:09.000Z',
        }),
      ],
      landedIds: new Set(),
    })
    const notice = rows.find((row) => row.kind === ERowKind.Notice)
    expect(notice).toMatchObject({ kind: ERowKind.Notice, tone: ENoticeTone.Failed })
  })

  it('lands a held fleet member at its release as one group card', () => {
    let seq = 0
    const fleetEvent = (body: Record<string, unknown>): RecordEvent => {
      seq += 1
      return recordEventSchema.parse({
        id: `evt_${seq}`,
        seq,
        threadId: 'thr_main',
        runId: 'run_1',
        depth: 0,
        epoch: 0,
        prevHash: '0'.repeat(64),
        at: '2026-11-08T20:00:00.000Z',
        ...body,
      }) as RecordEvent
    }
    const events = [
      fleetEvent({ type: 'turn-started', turnId: 't1', cause: 'input' }),
      fleetEvent({
        type: 'agent-spawned',
        agentId: 'thr_a',
        agentType: 'explore',
        intent: 'vault audit',
        mode: 'fresh',
        group: 'step-1',
      }),
      fleetEvent({
        type: 'agent-spawned',
        agentId: 'thr_b',
        agentType: 'explore',
        intent: 'vault audit',
        mode: 'fresh',
        group: 'step-1',
      }),
      fleetEvent({
        type: 'agent-ended',
        agentId: 'thr_a',
        agentType: 'explore',
        intent: 'vault audit',
        status: EAgentStatus.Finished,
        prose: 'a done',
        turns: 1,
        toolCalls: 1,
        held: true,
        at: '2026-11-08T20:00:05.000Z',
      }),
      fleetEvent({
        type: 'agent-reported',
        agentId: 'thr_c',
        agentType: 'explore',
        intent: 'vault audit',
        prose: 'a note',
        kind: 'progress',
        at: '2026-11-08T20:00:06.000Z',
      }),
      fleetEvent({
        type: 'agent-ended',
        agentId: 'thr_b',
        agentType: 'explore',
        intent: 'vault audit',
        status: EAgentStatus.Finished,
        prose: 'b done',
        turns: 1,
        toolCalls: 1,
        at: '2026-11-08T20:00:09.000Z',
      }),
      fleetEvent({ type: 'turn-started', turnId: 't2', cause: 'input' }),
    ]
    const spawns = [
      spawnOf({
        agentId: 'thr_a',
        status: EAgentStatus.Finished,
        endedAt: '2026-11-08T20:00:05.000Z',
        group: 'step-1',
      }),
      spawnOf({
        agentId: 'thr_b',
        status: EAgentStatus.Finished,
        endedAt: '2026-11-08T20:00:09.000Z',
        group: 'step-1',
      }),
    ]
    const dock = spawnDockOf({ items: spawns })
    const rows = rowsOf({
      entries: [
        {
          ...sampleEntryOf[EEntryKind.AgentReported],
          key: 'note-c',
          agentId: 'thr_c',
          agentType: 'explore',
          report: 'a note',
        },
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-a',
          agentId: 'thr_a',
          agentType: 'explore',
          report: 'a done',
        },
        {
          ...sampleEntryOf[EEntryKind.AgentEnded],
          key: 'end-b',
          agentId: 'thr_b',
          agentType: 'explore',
          report: 'b done',
        },
      ],
      working: false,
      spawns,
      landedIds: dock.landedIds,
      atOf: (id) => events.find((event) => event.id === id)?.at,
    })
    const spawnRows = rows.filter((row) => row.kind === ERowKind.Spawn)
    expect(spawnRows.map((row) => row.agentId)).toEqual(['thr_a', 'thr_b'])
    const groups = groupedSpawnRowsOf({ rows, overrideOf: () => undefined }).filter(
      (row) => row.kind === ERowKind.SpawnGroup,
    )
    expect(groups).toHaveLength(1)
    expect(
      groups[0]?.kind === ERowKind.SpawnGroup &&
        groups[0].members.flatMap((m) => (m.kind === ERowKind.Spawn ? [m.agentId] : [])),
    ).toEqual(['thr_a', 'thr_b'])
  })
})
