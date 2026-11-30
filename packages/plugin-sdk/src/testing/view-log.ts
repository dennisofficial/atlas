import {
  chainHash,
  ECompactionAnchor,
  EMPTY_VISIBILITY,
  GENESIS_HASH,
  isHolderStateType,
  isVisible,
  stepVisibility,
  toRunId,
  toThreadId,
  type LogHead,
  type RecordEvent,
} from '@dltech/atlas-core'

const THREAD = toThreadId('view-log')
const RUN = toRunId('view-log-run')
const START_MS = Date.parse('2026-11-02T12:00:00.000Z')

const rngOf = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const chainedOf = (bodies: readonly object[]): RecordEvent[] => {
  let head: LogHead = { seq: 0, hash: GENESIS_HASH }
  return bodies.map((body, index) => {
    const seq = head.seq + 1
    const event = {
      ...body,
      id: `${THREAD}:${seq}`,
      seq,
      threadId: THREAD,
      runId: RUN,
      depth: 0,
      at: new Date(START_MS + index * 1000).toISOString(),
      epoch: 1,
      prevHash: head.hash,
    } as RecordEvent
    head = { seq, hash: chainHash(event) }
    return event
  })
}

const MESSAGE_WORDS = ['deploy', 'review', 'fix the bug', 'write tests', 'refactor', 'ship it']

export const viewLogOf = (args: {
  seed: number
  length: number
  pool: readonly object[]
  edits?: boolean | undefined
}): RecordEvent[] => {
  const next = rngOf(args.seed)
  const int = (max: number): number => Math.floor(next() * max)
  const bodies: object[] = []
  let inbox = 0
  while (bodies.length < args.length) {
    const roll = next()
    if (roll < 0.5 && args.pool.length > 0) {
      bodies.push(args.pool[int(args.pool.length)] as object)
    } else if (roll < 0.62) {
      inbox += 1
      bodies.push({
        type: 'user-said',
        text: `${MESSAGE_WORDS[int(MESSAGE_WORDS.length)]} ${'x'.repeat(int(2000))}`,
        inboxId: inbox,
      })
    } else if (roll < 0.72) {
      bodies.push({
        type: 'assistant-said',
        parts: [{ type: 'text', text: MESSAGE_WORDS[int(MESSAGE_WORDS.length)] }],
      })
    } else if (roll < 0.8) {
      inbox += 1
      bodies.push({
        type: 'input-posted',
        inboxId: inbox,
        kind: 'message',
        postedAt: '2026-11-02T12:00:00.000Z',
        message: { text: `${MESSAGE_WORDS[int(MESSAGE_WORDS.length)]} ${'y'.repeat(int(1500))}` },
      })
    } else if (roll < 0.84 && inbox > 0) {
      bodies.push({ type: 'input-consumed', inboxId: 1 + int(inbox) })
    } else if (args.edits === true && roll < 0.9 && bodies.length > 8) {
      bodies.push({ type: 'history-rewound', toSeq: 2 + int(bodies.length - 6) })
    } else if (args.edits === true && roll < 0.95 && bodies.length > 10) {
      const fromSeq = 2 + int(bodies.length - 8)
      bodies.push({
        type: 'history-summarised',
        fromSeq,
        throughSeq: fromSeq + int(bodies.length - fromSeq - 2),
        anchor: ECompactionAnchor.Prefix,
        summary: 'summary',
      })
    }
  }
  return chainedOf(bodies)
}

export const listedByContext = (log: readonly RecordEvent[]): RecordEvent[] => {
  const visibility = log.reduce(stepVisibility, EMPTY_VISIBILITY)
  return log.filter((event) => isVisible(visibility, event) || isHolderStateType(event.type))
}

export const visibleOf = (log: readonly RecordEvent[]): RecordEvent[] => {
  const visibility = log.reduce(stepVisibility, EMPTY_VISIBILITY)
  return log.filter((event) => isVisible(visibility, event))
}
