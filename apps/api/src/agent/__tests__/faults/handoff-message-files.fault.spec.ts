import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  EAttachmentStore,
  EMessageOrigin,
  uploadPlacementsOf,
  type Attachment,
  type RecordBody,
} from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { DiskMediaStore, freshMediaRootOf } from '../../testing/disk-media-store'
import { recordedRequestsOf } from '../../testing/model-requests'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const GATE = join(tmpdir(), `atlas-message-files-gate-${RUN}`)
const MEDIA_ROOT = freshMediaRootOf({ root: join(tmpdir(), `atlas-message-files-${RUN}`) })
const REQUESTS = join(tmpdir(), `atlas-message-files-requests-${RUN}.jsonl`)
const CALL_ID = 'm1'
const TEXT_BODY = `ATLAS-MESSAGE-FILES-${RUN}\nthe second line\n`
const BINARY_BODY = Uint8Array.from([0, 1, 2, 3, 0xff, 0xfe, 0x00, 0x80, 7, 0x0a, 0x0d])

const DAEMON_URLS: Record<string, string> = {}

const KNOBS: HostKnobs = {
  plugins: true,
  pluginToolGate: { tool: 'send_message', waitFor: GATE, phase: 'after' },
  mediaStoreRoot: MEDIA_ROOT,
  modelRequestsFile: REQUESTS,
  daemonUrls: DAEMON_URLS,
}

const peerIdOf = (ctx: HandoffContext): string => `${ctx.sessionId}-peer`
const messageTextOf = (ctx: HandoffContext): string => `here is the report ${ctx.sessionId}`

type Row = { seq: number; type: string; event?: unknown }

const rowsOf = async (args: {
  ctx: HandoffContext
  threadId: string
  visible: boolean
}): Promise<Row[]> => {
  const page = await args.ctx.rig.plane.readEvents({
    threadId: args.threadId,
    afterSeq: 0,
    limit: 1_000,
    visible: args.visible,
  })
  return page.events.map((row) => ({ seq: row.seq, type: row.type, event: row }))
}

const senderRecordOf = (ctx: HandoffContext): Promise<Row[]> =>
  rowsOf({ ctx, threadId: ctx.threadId, visible: false })

const peerRecordOf = (ctx: HandoffContext): Promise<Row[]> =>
  rowsOf({ ctx, threadId: `thread-${peerIdOf(ctx)}`, visible: false })

const ofType = <T>(rows: readonly Row[], type: string): T[] =>
  rows.filter((row) => row.type === type).map((row) => row.event as T)

type Posted = { message?: { text?: string; clientId?: string; attachments?: Attachment[] } }
type Said = { type: 'user-said'; text: string; via?: string; sender?: { session: string } }

const postedOf = async (ctx: HandoffContext): Promise<Posted[]> =>
  ofType<Posted>(await peerRecordOf(ctx), 'input-posted').filter(
    (post) => post.message?.text === messageTextOf(ctx),
  )

const saidOf = async (ctx: HandoffContext): Promise<Said[]> =>
  ofType<Said>(await peerRecordOf(ctx), 'user-said').filter(
    (said) => said.text === messageTextOf(ctx),
  )

const uploadsOfAttachments = (post: Posted): Attachment[] =>
  (post.message?.attachments ?? []).filter(
    (attachment) => attachment.content.store === EAttachmentStore.Upload,
  )

const sendResultCountOf = async (ctx: HandoffContext): Promise<number> =>
  ofType<{ callId: string; interrupted?: boolean }>(
    await senderRecordOf(ctx),
    'tool-result',
  ).filter((result) => result.callId === CALL_ID).length

const placementsOf = async (ctx: HandoffContext): Promise<Map<string, string>> => {
  const facts = (await peerRecordOf(ctx))
    .map((row) => row.event as RecordBody)
    .flatMap((body) =>
      body.type === 'fact-recorded'
        ? [{ type: body.type, key: body.key, kind: body.kind, value: body.value }]
        : [],
    )
  const placements = uploadPlacementsOf(facts)
  return new Map(
    [...placements].flatMap(([fileId, placement]) =>
      placement.state === 'ready' ? [[fileId, placement.path] as [string, string]] : [],
    ),
  )
}

const peerRequestTextOf = (ctx: HandoffContext): string => {
  if (!existsSync(REQUESTS)) return ''
  return recordedRequestsOf(REQUESTS)
    .filter((request) => request.sessionId === peerIdOf(ctx))
    .map((request) => JSON.stringify(request.assembled))
    .join('\n')
}

const bytesAt = (path: string): Uint8Array => {
  try {
    return new Uint8Array(readFileSync(path))
  } catch {
    throw new Error(`nothing is stored at ${path}`)
  }
}

const expectDelivery = async (args: {
  ctx: HandoffContext
  expected: ReadonlyMap<string, Uint8Array>
}): Promise<void> => {
  const { ctx, expected } = args
  await waitUntil({
    what: 'the peer to say the message',
    check: async () => (await saidOf(ctx)).length === 1,
    timeoutMs: 60_000,
  })
  const posts = await postedOf(ctx)
  expect(posts).toHaveLength(1)
  const [post] = posts
  const uploads = uploadsOfAttachments(post ?? {})
  expect(uploads).toHaveLength(expected.size)
  for (const upload of uploads) {
    expect(upload.content.store).toBe(EAttachmentStore.Upload)
    expect(upload.id).toBe(
      upload.content.store === EAttachmentStore.Upload ? upload.content.uploadId : '',
    )
  }
  const [said] = await saidOf(ctx)
  expect(said?.via).toBe(EMessageOrigin.PeerAgent)
  expect(said?.sender?.session).toBe(ctx.sessionId)
  expect(new Set(uploads.map((upload) => upload.name))).toEqual(new Set(expected.keys()))

  await waitUntil({
    what: 'the peer to place both files',
    check: async () => (await placementsOf(ctx)).size >= expected.size,
    timeoutMs: 60_000,
  })
  await waitUntil({
    what: 'the peer model request to carry the message and its files',
    check: async () => {
      const assembled = peerRequestTextOf(ctx)
      if (!assembled.includes(messageTextOf(ctx))) return false
      const placements = await placementsOf(ctx)
      if (placements.size < expected.size) return false
      return [...placements.values()].every((path) => assembled.includes(path))
    },
    timeoutMs: 60_000,
  })
  const placements = await placementsOf(ctx)
  for (const upload of uploads) {
    const path = placements.get(upload.id)
    if (path === undefined) throw new Error(`${upload.name} was never placed`)
    const bytes = expected.get(upload.name)
    if (bytes === undefined) throw new Error(`unexpected attachment ${upload.name}`)
    expect(bytesAt(path)).toEqual(bytes)
  }
  const assembled = peerRequestTextOf(ctx)
  for (const path of placements.values()) expect(assembled).toContain(path)
  expect(assembled).toContain(messageTextOf(ctx))
  const record = JSON.stringify(await peerRecordOf(ctx))
  expect(record).not.toContain('the second line')
  expect(record).not.toContain(Buffer.from(BINARY_BODY).toString('base64'))
}

const openGate = (): void => {
  writeFileSync(GATE, '')
}

describeHandoff({
  name: 'a message with files survives the sender host dying without its source files',
  prompt: 'send the report to the peer',
  podRestart: 'survives',
  knobs: KNOBS,

  takeOverScripts({ sessionId, ctx }) {
    return {
      [sessionId]: [{ text: 'host b finished' }],
      [peerIdOf(ctx)]: [{ text: 'got the report' }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    rmSync(GATE, { force: true })
    const textPath = ctx.path('report.txt')
    const binaryPath = ctx.path('blob.bin')
    writeFileSync(textPath, TEXT_BODY)
    writeFileSync(binaryPath, Buffer.from(BINARY_BODY))

    const peerId = peerIdOf(ctx)
    await ctx.rig.newSession({ sessionId: peerId })
    const peerDaemon = await ctx.rig.spawnDaemonFor({ sessionId: peerId })
    DAEMON_URLS[peerId] = peerDaemon.url

    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              {
                callId: CALL_ID,
                name: 'send_message',
                input: { to: peerId, text: messageTextOf(ctx), files: [textPath, binaryPath] },
              },
            ],
          },
          { text: 'host a finished' },
        ],
        [peerId]: [{ text: 'got the report' }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the message to be posted to the peer',
      check: async () => (await postedOf(ctx)).length === 1,
      timeoutMs: 60_000,
    })
    rmSync(textPath, { force: true })
    rmSync(binaryPath, { force: true })
    return hostA
  },

  async inFlight(ctx) {
    expect(await sendResultCountOf(ctx)).toBe(0)
    expect(await postedOf(ctx)).toHaveLength(1)
    for (const name of ['report.txt', 'blob.bin']) {
      expect(existsSync(ctx.paths[name] ?? '')).toBe(false)
    }
  },

  release: async () => {
    openGate()
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the sender to record the send result',
      check: async () => (await sendResultCountOf(ctx)) === 1,
      timeoutMs: 60_000,
    })
    const results = ofType<{ callId: string; interrupted?: boolean }>(
      await senderRecordOf(ctx),
      'tool-result',
    ).filter((result) => result.callId === CALL_ID)
    expect(results[0]?.interrupted).toBeUndefined()
    expect(JSON.stringify(results[0])).toContain(peerIdOf(ctx))
    const expected = new Map([
      ['report.txt', new TextEncoder().encode(TEXT_BODY)],
      ['blob.bin', BINARY_BODY],
    ])
    await expectDelivery({ ctx, expected })

    await ctx.rig.plane.setSessionArchived({
      sessionId: ctx.sessionId,
      archivedAt: new Date().toISOString(),
    })
    const store = new DiskMediaStore({ root: MEDIA_ROOT })
    for (const upload of uploadsOfAttachments((await postedOf(ctx))[0] ?? {})) {
      if (upload.content.store !== EAttachmentStore.Upload) continue
      const stored = await store.read({ pathname: upload.content.pathname })
      const bytes = expected.get(upload.name)
      if (bytes === undefined) throw new Error(`unexpected attachment ${upload.name}`)
      expect(stored).toEqual(bytes)
    }
    await expectDelivery({ ctx, expected })
  },

  async runs(ctx) {
    return await sendResultCountOf(ctx)
  },
})
