import { EMessageOrigin } from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'
import type { FaultRig } from '../../src/agent/testing/fault-rig'

import type { Hop } from './probe-client'
import type { BenchSession } from './sessions'

const POLL_MS = 100

export type Latency = {
  sessionId: string
  turn: number
  postMs: number
  wakeMs: number | undefined
  consumedMs: number | undefined
  startedMs: number | undefined
  modelMs: number | undefined
  deltaMs: number | undefined
  endMs: number
}

export type PostedTurn = {
  session: BenchSession
  sentAt: number
  postedAt: number
  afterSeq: number
}

export const postTurn = async (args: {
  rig: FaultRig
  session: BenchSession
  text: string
}): Promise<PostedTurn> => {
  const { session } = args
  const afterSeq = (await args.rig.plane.head({ threadId: session.threadId })).seq
  const sentAt = Date.now()
  await args.rig.plane.post({
    sessionId: session.sessionId,
    kind: INBOX_KIND_MESSAGE,
    payload: JSON.stringify({ text: args.text, via: EMessageOrigin.Operator }),
  })
  return { session, sentAt, postedAt: Date.now(), afterSeq }
}

const atOf = (row: { event: unknown }): number =>
  Date.parse(String((row.event as { at: string }).at))

export const awaitTurnEnd = async (args: {
  rig: FaultRig
  posted: PostedTurn
  timeoutMs: number
}): Promise<{ endedAt: number; consumedAt: number | undefined; startedAt: number | undefined }> => {
  const { posted } = args
  const deadline = Date.now() + args.timeoutMs
  while (Date.now() < deadline) {
    const page = await args.rig.plane.readEvents({
      threadId: posted.session.threadId,
      afterSeq: posted.afterSeq,
      limit: 200,
      visible: false,
      onlyTypes: ['user-said', 'turn-started', 'turn-ended'],
    })
    const ended = page.events.find((row) => row.type === 'turn-ended')
    if (ended !== undefined) {
      const first = (type: string) => page.events.find((row) => row.type === type)
      const consumed = first('user-said')
      const started = first('turn-started')
      return {
        endedAt: Date.now(),
        consumedAt: consumed === undefined ? undefined : atOf({ event: consumed }),
        startedAt: started === undefined ? undefined : atOf({ event: started }),
      }
    }
    await Bun.sleep(POLL_MS)
  }
  throw new Error(`turn on ${posted.session.sessionId} did not end in ${args.timeoutMs} ms`)
}

const firstHop = (args: {
  hops: readonly Hop[]
  kind: Hop['kind']
  sessionId: string
  after: number
}) =>
  args.hops.find(
    (hop) => hop.kind === args.kind && hop.sessionId === args.sessionId && hop.at >= args.after,
  )?.at

export const latencyOf = (args: {
  posted: PostedTurn
  turn: number
  ended: Awaited<ReturnType<typeof awaitTurnEnd>>
  hops: readonly Hop[]
}): Latency => {
  const { posted, ended } = args
  const { sessionId } = posted.session
  const since = (at: number | undefined): number | undefined =>
    at === undefined ? undefined : Math.max(0, at - posted.sentAt)
  const find = (kind: Hop['kind']) =>
    firstHop({ hops: args.hops, kind, sessionId, after: posted.sentAt })
  return {
    sessionId,
    turn: args.turn,
    postMs: posted.postedAt - posted.sentAt,
    wakeMs: since(find('wake')),
    consumedMs: since(ended.consumedAt),
    startedMs: since(ended.startedAt),
    modelMs: since(find('model-request')),
    deltaMs: since(find('first-delta')),
    endMs: ended.endedAt - posted.sentAt,
  }
}
