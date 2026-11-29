import { describe, expect, it } from 'bun:test'
import { EBlockKind, toCallId } from '@dltech/atlas-core'
import { EStreamBlockKind } from '@dltech/atlas-protocol'

import { EStepEnd, toStepId } from '../../channel'
import type { OpenOverlay } from '../../stream'
import { assembleTranscript } from '../derive-transcript'
import { overlayStepOf } from '../overlay-step'
import { EEntryKind } from '../transcript-model'

const open: OpenOverlay = {
  key: { runId: 'run-1', step: 2, attempt: 0 },
  blocks: [
    { block: 'r0', kind: EStreamBlockKind.Reasoning, text: 'hmm' },
    { block: 't0', kind: EStreamBlockKind.Text, text: 'Hel' },
  ],
  afterSeq: 0,
  ended: false,
}

describe('overlayStepOf', () => {
  it('is empty when no overlay is open', () => {
    expect(overlayStepOf(undefined)).toEqual([])
  })

  it('maps the key to a step id and the blocks to text and reasoning', () => {
    expect(overlayStepOf(open)).toEqual([
      {
        stepId: toStepId('run-1:2:0'),
        blocks: [
          { id: 'r0', kind: EBlockKind.Reasoning, text: 'hmm' },
          { id: 't0', kind: EBlockKind.Text, text: 'Hel' },
        ],
        calls: [],
        end: null,
        supersededBy: null,
        errorMessage: null,
      },
    ])
  })

  it('marks an ended overlay as a completed step', () => {
    expect(overlayStepOf({ ...open, ended: true })[0]?.end).toBe(EStepEnd.Completed)
  })

  it('gives assembleTranscript a streaming reply and a thought', () => {
    const model = assembleTranscript({ durable: [], live: overlayStepOf(open) })

    expect(model.streaming).toBe(true)
    expect(model.entries.map((entry) => [entry.kind, entry.text])).toEqual([
      [EEntryKind.ModelThought, 'hmm'],
      [EEntryKind.ModelSaid, 'Hel'],
    ])
  })

  describe('tool input', () => {
    const writing: OpenOverlay = {
      ...open,
      blocks: [
        { block: 'r0', kind: EStreamBlockKind.Reasoning, text: 'hmm' },
        {
          block: 'c1',
          kind: EStreamBlockKind.ToolInput,
          tool: 'write',
          text: '{"file_path":"a.md","content":"# Ti',
        },
        { block: 't0', kind: EStreamBlockKind.Text, text: 'Hel' },
        { block: 'c2', kind: EStreamBlockKind.ToolInput, tool: 'bash', text: '{"command":"ls"}' },
        { block: 'c3', kind: EStreamBlockKind.ToolInput, text: '{"x":1}' },
      ],
    }

    it('turns tool-input blocks into live calls with partial input', () => {
      const [step] = overlayStepOf(writing)
      expect(step?.blocks.map((block) => block.id)).toEqual(['r0', 't0'])
      expect(step?.calls).toEqual([
        {
          callId: toCallId('c1'),
          name: 'write',
          input: { file_path: 'a.md', content: '# Ti' },
          at: null,
          precededByBlocks: 1,
        },
        {
          callId: toCallId('c2'),
          name: 'bash',
          input: { command: 'ls' },
          at: null,
          precededByBlocks: 2,
        },
      ])
    })

    it('derives streaming tool runs, with the first one above the thought', () => {
      const model = assembleTranscript({ durable: [], live: overlayStepOf(writing) })

      expect(model.streaming).toBe(true)
      expect(model.entries.map((entry) => entry.kind)).toEqual([
        EEntryKind.ToolsRan,
        EEntryKind.ModelThought,
        EEntryKind.ModelSaid,
        EEntryKind.ToolsRan,
      ])
      const run = model.entries.find((entry) => entry.kind === EEntryKind.ToolsRan)
      expect(run?.kind === EEntryKind.ToolsRan && run.run.calls[0]?.name).toBe('write')
    })
  })
})
