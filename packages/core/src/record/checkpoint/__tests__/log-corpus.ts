import { ECompactionAnchor } from '../../../events/body'
import { GENESIS_HASH, chainHash, type LogHead } from '../../chain'
import { EInputConsumed, type RecordEvent, type RecordEventBody } from '../../event'
import { toRunId, toThreadId } from '../../../events/ids'
import {
  factBodies,
  initialSim,
  inputBodies,
  searchBodies,
  settleBodies,
  toolBodies,
  turnEndBodies,
  turnStartBodies,
  workspaceBodies,
  type Bodies,
  type SimState,
} from './log-corpus-parts'
import { crewBodies, failureBodies, lifecycleBodies, resizeBodies } from './log-corpus-world'
import { rngOf, type Rng } from './rng'

export const THREAD = toThreadId('thread-1')
const RUN = toRunId('run-1')
const START_MS = Date.parse('2026-11-02T12:00:00.000Z')

export const chainBodies = (bodies: readonly RecordEventBody[]): RecordEvent[] => {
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

export type CorpusOptions = { seed: number; turns: number; edits: boolean }

type Action = { weight: number; run(args: { sim: SimState; rng: Rng }): Bodies }

const ACTIONS: readonly Action[] = [
  { weight: 4, run: toolBodies },
  { weight: 2, run: searchBodies },
  { weight: 1, run: settleBodies },
  { weight: 1, run: factBodies },
  { weight: 1, run: crewBodies },
  { weight: 1, run: lifecycleBodies },
  { weight: 1, run: resizeBodies },
  { weight: 1, run: failureBodies },
  { weight: 1, run: inputBodies },
]

const rewindCommandBodies = (args: { sim: SimState; toSeq: number }): Bodies => {
  args.sim.inbox += 1
  const inboxId = args.sim.inbox
  return [
    { type: 'input-posted', inboxId, kind: 'command:rewind', postedAt: '2026-11-02T12:00:00.000Z' },
    {
      type: 'input-consumed',
      inboxId,
      consumed: EInputConsumed.Command,
      command: { name: 'rewind', argumentText: '', text: '/rewind' },
    },
    { type: 'history-rewound', toSeq: args.toSeq, inboxId },
  ]
}

const editBodies = (args: { sim: SimState; rng: Rng; seq: number }): Bodies => {
  const { sim, rng, seq } = args
  if (seq < 20) return []
  const toSeq = 2 + rng.int(seq - 10)
  if (rng.chance(0.5)) return rewindCommandBodies({ sim, toSeq })
  const fromSeq = 2 + rng.int(Math.max(1, seq - 12))
  const throughSeq = fromSeq + rng.int(Math.max(1, seq - fromSeq - 4))
  return [
    {
      type: 'history-summarised',
      fromSeq,
      throughSeq,
      anchor: ECompactionAnchor.Prefix,
      summary: 'summary',
    },
    { type: 'rotated', handoff: 'h' },
  ]
}

const turnBodies = (args: { sim: SimState; rng: Rng; seqOf: () => number; edits: boolean }) => {
  const { sim, rng } = args
  const bodies: Bodies = [...inputBodies({ sim, rng }), ...turnStartBodies({ sim, rng })]
  const steps = 1 + rng.int(5)
  for (let index = 0; index < steps; index += 1) {
    const total = ACTIONS.reduce((sum, action) => sum + action.weight, 0)
    let pick = rng.int(total)
    for (const action of ACTIONS) {
      pick -= action.weight
      if (pick < 0) {
        bodies.push(...action.run({ sim, rng }))
        break
      }
    }
  }
  if (rng.chance(0.85)) bodies.push(...turnEndBodies({ sim, rng }))
  if (args.edits && rng.chance(0.15)) {
    bodies.push(...editBodies({ sim, rng, seq: args.seqOf() + bodies.length }))
  }
  return bodies
}

export const generateLog = (options: CorpusOptions): RecordEvent[] => {
  const rng = rngOf(options.seed)
  const sim = initialSim()
  const bodies: Bodies = workspaceBodies({ sim, rng })
  for (let turn = 0; turn < options.turns; turn += 1) {
    bodies.push(...turnBodies({ sim, rng, seqOf: () => bodies.length, edits: options.edits }))
  }
  return chainBodies(bodies)
}

export const generateLogWithoutEdits = (args: { seed: number; turns: number }): RecordEvent[] =>
  generateLog({ ...args, edits: false })
