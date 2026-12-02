import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  EAttachmentStore,
  EMessageOrigin,
  mediaPathname,
  uploadPlacementsOf,
  type Attachment,
  type RecordBody,
} from '@dltech/atlas-core'
import { sha256Hex } from '@dltech/atlas-media'
import { expect } from 'bun:test'

import { waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { DiskMediaStore, freshMediaRootOf } from '../../testing/disk-media-store'
import type { HostKnobs } from '../../testing/fault-rig'

export const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
export const GATE = join(tmpdir(), `atlas-captures-gate-${RUN}`)
export const MEDIA_ROOT = freshMediaRootOf({ root: join(tmpdir(), `atlas-captures-${RUN}`) })
export const USER = 'user-1'
export const CALL_ID = 'm1'

export const PNG = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
)
export const NOTES = new TextEncoder().encode(`the notes line ${RUN}\n`)
export const REPORT = new TextEncoder().encode(`the report line ${RUN}\nthe second report line\n`)
const DECOY = new TextEncoder().encode(`replaced after capture ${RUN}\n`)

const DAEMON_URLS: Record<string, string> = {}

export const registerDaemonUrl = (args: { sessionId: string; url: string }): void => {
  DAEMON_URLS[args.sessionId] = args.url
}

export const KNOBS: HostKnobs = {
  plugins: true,
  pluginToolGate: { tool: 'send_message', waitFor: GATE, phase: 'after' },
  mediaStoreRoot: MEDIA_ROOT,
  daemonUrls: DAEMON_URLS,
}

const chartPathOf = (ctx: HandoffContext): string => ctx.path('chart.png')
const notesPathOf = (ctx: HandoffContext): string => ctx.path('notes.txt')
const plotPathOf = (ctx: HandoffContext): string => ctx.path('plot.png')
const reportPathOf = (ctx: HandoffContext): string => ctx.path('report.txt')
const reportDestinationOf = (ctx: HandoffContext): string => `file://${reportPathOf(ctx)}`

export const peerIdOf = (ctx: HandoffContext): string => `${ctx.sessionId}-peer`

export const assistantTextOf = (ctx: HandoffContext): string =>
  `here is the chart ${ctx.sessionId}\n\n![chart](${chartPathOf(ctx)})\n\nnotes: [notes](${notesPathOf(ctx)})`

export const sendTextOf = (ctx: HandoffContext): string =>
  `here is the plot ${ctx.sessionId}\n\n![plot](${plotPathOf(ctx)})\n\nthe report is [here][report].\n\n[report]: ${reportDestinationOf(ctx)}\n`

export const prepareSources = (ctx: HandoffContext): void => {
  writeFileSync(chartPathOf(ctx), Buffer.from(PNG))
  writeFileSync(notesPathOf(ctx), Buffer.from(NOTES))
  writeFileSync(plotPathOf(ctx), Buffer.from(PNG))
  writeFileSync(reportPathOf(ctx), Buffer.from(REPORT))
}

type Row = { seq: number; type: string; event?: unknown }

type Posted = { message?: { text?: string; clientId?: string; attachments?: Attachment[] } }
type Said = { type: 'user-said'; text: string; via?: string; sender?: { session: string } }
type AssistantSaid = { parts: { type: string; text?: string }[]; attachments?: Attachment[] }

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

const peersOf = (ctx: HandoffContext): Promise<Row[]> =>
  rowsOf({ ctx, threadId: `thread-${peerIdOf(ctx)}`, visible: false })

const ofType = <T>(rows: readonly Row[], type: string): T[] =>
  rows.filter((row) => row.type === type).map((row) => row.event as T)

const postedOf = async (ctx: HandoffContext): Promise<Posted[]> =>
  ofType<Posted>(await peersOf(ctx), 'input-posted').filter(
    (post) => post.message?.text === sendTextOf(ctx),
  )

const saidOf = async (ctx: HandoffContext): Promise<Said[]> =>
  ofType<Said>(await peersOf(ctx), 'user-said').filter((said) => said.text === sendTextOf(ctx))

const assistantSaidOf = async (ctx: HandoffContext): Promise<AssistantSaid[]> =>
  ofType<AssistantSaid>(await senderRecordOf(ctx), 'assistant-said').filter(
    (said) =>
      said.parts
        .filter((part) => part.type === 'text')
        .map((part) => part.text ?? '')
        .join('\n\n') === assistantTextOf(ctx),
  )

export const sendResultCountOf = async (ctx: HandoffContext): Promise<number> =>
  ofType<{ callId: string; interrupted?: boolean }>(
    await senderRecordOf(ctx),
    'tool-result',
  ).filter((result) => result.callId === CALL_ID).length

const placementsOf = async (ctx: HandoffContext): Promise<Map<string, string>> => {
  const facts = (await peersOf(ctx))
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

const uploadOf = (attachments: readonly Attachment[]): Attachment | undefined =>
  attachments.find((attachment) => attachment.content.store === EAttachmentStore.Upload)

const mediaOf = (attachments: readonly Attachment[]): Attachment | undefined =>
  attachments.find((attachment) => attachment.content.store === EAttachmentStore.Media)

const uploadPathOf = (attachment: Attachment | undefined): string =>
  attachment?.content.store === EAttachmentStore.Upload ? attachment.content.pathname : ''

const uploadIdOf = (attachment: Attachment | undefined): string =>
  attachment?.content.store === EAttachmentStore.Upload ? attachment.content.uploadId : ''

const mediaHashOf = (attachment: Attachment | undefined): string =>
  attachment?.content.store === EAttachmentStore.Media ? attachment.content.hash : ''

const bytesAt = (path: string): Uint8Array => {
  try {
    return new Uint8Array(readFileSync(path))
  } catch {
    throw new Error(`nothing is stored at ${path}`)
  }
}

const storedOf = async (pathname: string): Promise<Uint8Array | null> =>
  await new DiskMediaStore({ root: MEDIA_ROOT }).read({ pathname })

export const replaceSource = (path: string): void => {
  rmSync(path, { force: true })
  writeFileSync(path, Buffer.from(DECOY))
}

export const chartSourceOf = chartPathOf
export const notesSourceOf = notesPathOf
export const plotSourceOf = plotPathOf
export const reportSourceOf = reportPathOf

const sourcePathsOf = (ctx: HandoffContext): string[] => [
  chartPathOf(ctx),
  notesPathOf(ctx),
  plotPathOf(ctx),
  reportPathOf(ctx),
]

export const expectPostedOnce = async (ctx: HandoffContext): Promise<void> => {
  expect(await postedOf(ctx)).toHaveLength(1)
}

export const expectSenderCaptures = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the assistant message to carry its captured chart and notes',
    check: async () => (await assistantSaidOf(ctx)).some((said) => said.attachments?.length === 2),
    timeoutMs: 60_000,
  })
  const [message] = await assistantSaidOf(ctx)
  const attachments = message?.attachments ?? []
  expect(attachments.map((attachment) => attachment.source)).toEqual([
    chartPathOf(ctx),
    notesPathOf(ctx),
  ])
  expect(mediaHashOf(mediaOf(attachments))).toBe(sha256Hex(PNG))
  expect(uploadPathOf(uploadOf(attachments))).not.toBe('')
}

export const expectSendCaptures = async (ctx: HandoffContext): Promise<void> => {
  try {
    await waitUntil({
      what: 'the outbound message to reach the peer',
      check: async () => (await postedOf(ctx)).length === 1,
      timeoutMs: 60_000,
    })
  } catch (error) {
    const posts = ofType<Posted>(await peersOf(ctx), 'input-posted').map(
      (post) => post.message?.text ?? '',
    )
    const results = ofType<unknown>(await senderRecordOf(ctx), 'tool-result')
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}\npeer posts: ${JSON.stringify(posts)}\nsend results: ${JSON.stringify(results)}`,
    )
  }
  const [post] = await postedOf(ctx)
  const attachments = post?.message?.attachments ?? []
  expect(new Set(attachments.map((attachment) => attachment.source))).toEqual(
    new Set([plotPathOf(ctx), reportDestinationOf(ctx)]),
  )
  const upload = uploadOf(attachments)
  expect(upload?.name).toBe('report.txt')
  expect(uploadPathOf(upload)).not.toBe('')
  const media = mediaOf(attachments)
  expect(media?.name).toBe('plot.png')
  expect(mediaHashOf(media)).toBe(sha256Hex(PNG))
}

export const removeSources = (ctx: HandoffContext): void => {
  for (const path of sourcePathsOf(ctx)) replaceSource(path)
}

export const expectSourcesReplaced = (ctx: HandoffContext): void => {
  for (const path of sourcePathsOf(ctx)) expect(bytesAt(path)).toEqual(DECOY)
}

const expectDelivery = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the peer to say the message',
    check: async () => (await saidOf(ctx)).length === 1,
    timeoutMs: 60_000,
  })
  const posts = await postedOf(ctx)
  expect(posts).toHaveLength(1)
  const upload = uploadOf(posts[0]?.message?.attachments ?? [])
  expect(upload?.name).toBe('report.txt')
  const [said] = await saidOf(ctx)
  expect(said?.via).toBe(EMessageOrigin.PeerAgent)
  expect(said?.sender?.session).toBe(ctx.sessionId)

  await waitUntil({
    what: 'the peer to place the captured report',
    check: async () => (await placementsOf(ctx)).size >= 1,
    timeoutMs: 60_000,
  })
  const path = (await placementsOf(ctx)).get(uploadIdOf(upload))
  if (path === undefined) throw new Error('the report was never placed for the peer')
  expect(bytesAt(path)).toEqual(REPORT)
}

const expectDurableBlobs = async (ctx: HandoffContext): Promise<void> => {
  const hash = sha256Hex(PNG)
  expect(await storedOf(mediaPathname({ userId: USER, hash }))).toEqual(PNG)
  const [message] = await assistantSaidOf(ctx)
  const attachments = message?.attachments ?? []
  expect(mediaHashOf(mediaOf(attachments))).toBe(hash)
  expect(await storedOf(uploadPathOf(uploadOf(attachments)))).toEqual(NOTES)
  const record = JSON.stringify(await senderRecordOf(ctx))
  expect(record).not.toContain(Buffer.from(PNG).toString('base64'))
  expect(record).not.toContain(`the notes line ${RUN}`)
  expect(record).not.toContain('the second report line')
}

export const expectEverything = async (ctx: HandoffContext): Promise<void> => {
  await expectDelivery(ctx)
  await expectDurableBlobs(ctx)
  await ctx.rig.plane.setSessionArchived({
    sessionId: ctx.sessionId,
    archivedAt: new Date().toISOString(),
  })
  await expectDurableBlobs(ctx)
  await expectDelivery(ctx)
}

export const openGate = (): void => {
  writeFileSync(GATE, '')
}
