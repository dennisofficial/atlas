import { ECompactionAnchor } from '../../../events/body'
import { toCallId } from '../../../events/ids'
import type { RecordEvent } from '../../event'
import { ETurnCause, ETurnEndedBy, ETurnOutcome } from '../../turns'
import { TOOL_SEARCH_NAME } from '../../../tools/deferred'
import { chainBodies } from './log-corpus'
import { rngOf } from './rng'
import { textOf, type Bodies } from './log-corpus-parts'

const TURNS = 355
const TOOLS_PER_TURN = 13

export const orthoShapedLog = (): RecordEvent[] => {
  const rng = rngOf(2026)
  const bodies: Bodies = []
  let call = 0
  for (let turn = 1; turn <= TURNS; turn += 1) {
    const turnId = `turn-${turn}`
    bodies.push(
      {
        type: 'input-posted',
        inboxId: turn,
        kind: 'message',
        postedAt: '2026-11-02T12:00:00.000Z',
        message: { text: textOf(rng, 20) },
      },
      { type: 'turn-started', turnId, cause: ETurnCause.Input },
      { type: 'user-said', text: textOf(rng, 20), inboxId: turn },
      {
        type: 'resource-loaded',
        resource: 'memory',
        fingerprint: `fp-${turn}`,
        value: textOf(rng, 2000),
      },
    )
    for (let tool = 0; tool < TOOLS_PER_TURN; tool += 1) {
      if (tool === 0 && turn % 57 === 0) {
        call += 1
        const searchId = toCallId(`call-${call}`)
        bodies.push(
          { type: 'assistant-said', parts: [{ type: 'text', text: textOf(rng, 4) }] },
          {
            type: 'tool-called',
            callId: searchId,
            name: TOOL_SEARCH_NAME,
            input: { query: 'docs search' },
            ordinal: 0,
          },
          { type: 'tool-dispatched', callId: searchId, name: TOOL_SEARCH_NAME, bootId: 'boot-1' },
          {
            type: 'tool-result',
            callId: searchId,
            name: TOOL_SEARCH_NAME,
            output: 'found',
            discoveredTools: ['mcp__docs__search'],
          },
        )
      }
      call += 1
      const callId = toCallId(`call-${call}`)
      bodies.push(
        { type: 'assistant-said', parts: [{ type: 'text', text: textOf(rng, 12) }] },
        {
          type: 'tool-called',
          callId,
          name: 'bash',
          input: { command: textOf(rng, 6) },
          ordinal: 0,
        },
        { type: 'tool-dispatched', callId, name: 'bash', bootId: 'boot-1' },
        {
          type: 'fact-recorded',
          key: `${callId}.0`,
          kind: 'effect-started',
          value: { op: 'bash', digest: 'd' },
        },
        { type: 'tool-result', callId, name: 'bash', output: textOf(rng, 300) },
      )
    }
    bodies.push({ type: 'fact-recorded', key: `note-${turn}`, kind: 'note', value: { n: turn } })
    bodies.push({
      type: 'turn-ended',
      turnId,
      outcome: ETurnOutcome.Completed,
      by: ETurnEndedBy.Agent,
    })
    if (turn % 70 === 0) bodies.push({ type: 'rotated', handoff: 'h' })
    if (turn % 71 === 0) {
      const seq = bodies.length + 1
      bodies.push({ type: 'history-rewound', toSeq: seq - 40 })
    }
    if (turn % 73 === 0) {
      const seq = bodies.length + 1
      bodies.push({
        type: 'history-summarised',
        fromSeq: 2,
        throughSeq: Math.max(3, seq - 400),
        anchor: ECompactionAnchor.Prefix,
        summary: 's',
      })
    }
  }
  return chainBodies(bodies)
}
