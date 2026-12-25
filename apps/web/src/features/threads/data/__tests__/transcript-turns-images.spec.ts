import { describe, expect, it } from 'bun:test'

import { EWorkAction, type WorkCall } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { ETranscriptKind, type TranscriptItem } from '../transcript-items'
import { ESegmentKind, ETurnKind, turnsOf } from '../transcript-turns'

const WORK_READ: WorkCall = {
  action: EWorkAction.Read,
  path: 'shot.png',
  running: false,
  failed: false,
  live: 'Reading shot.png',
}

const read = (args: { id: string; at: string; pictured: boolean }): TranscriptItem => ({
  kind: ETranscriptKind.Tools,
  id: args.id,
  calls: [
    {
      id: `${args.id}-0`,
      kind: EToolKind.Read,
      state: EToolState.Done,
      label: 'shot.png',
      work: WORK_READ,
      ...(args.pictured
        ? {
            image: {
              id: `${args.id}-0#image`,
              picture: {
                kind: 'media' as const,
                media: {
                  hash: 'f'.repeat(64),
                  mediaType: 'image/png' as const,
                  size: 4,
                  width: 2,
                  height: 2,
                },
              },
              alt: 'shot.png',
            },
          }
        : {}),
    },
  ],
  at: args.at,
})

const segmentsOf = (args: { working: boolean }) =>
  turnsOf({
    items: [
      { kind: ETranscriptKind.User, id: 'u1', text: 'u1', at: 't0' },
      read({ id: 'r1', at: 't1', pictured: false }),
      read({ id: 'r2', at: 't2', pictured: true }),
      read({ id: 'r3', at: 't3', pictured: false }),
    ],
    working: args.working,
  }).flatMap((turn) => (turn.kind === ETurnKind.Agent ? turn.segments : []))

describe('an image the agent read', () => {
  for (const working of [false, true]) {
    it(`stays in one work group with the calls around it, working: ${working}`, () => {
      const segments = segmentsOf({ working })

      expect(segments).toHaveLength(1)
      const [work] = segments
      if (work?.kind !== ESegmentKind.Work) throw new Error('expected a work group')
      expect(work.items.map((item) => item.id)).toEqual(['r1', 'r2', 'r3'])
      expect(work.running).toBe(working)
    })
  }
})
