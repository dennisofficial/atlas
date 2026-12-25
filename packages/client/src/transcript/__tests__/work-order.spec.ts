import { describe, expect, it } from 'bun:test'

import { toThreadId, type EventDraft } from '@dltech/atlas-core'
import { toolRuns } from '@dltech/atlas-tool-view'

import { deriveTranscript } from '../derive-transcript'
import { EThinkingVisibility } from '../thinking-fold'
import { EEntryKind, type TranscriptEntry } from '../transcript-model'
import { log } from './fixture'
import { called, callId, result } from './tool-fixture'

const thinking = (text: string): EventDraft => ({
  type: 'assistant-said',
  parts: [{ type: 'reasoning', text }],
})

const rotated = (): EventDraft => ({ type: 'rotated', handoff: 'the brief' })

const ran = (n: number): EventDraft[] => [called({ n, name: 'bash' }), result({ n, name: 'bash' })]

const pictured = (n: number): EventDraft => ({
  type: 'tool-result',
  callId: callId(n),
  name: 'read',
  output: { path: `/repo/${n}.png`, mediaType: 'image/png' },
  modelParts: [
    {
      type: 'media',
      media: { hash: 'f'.repeat(64), mediaType: 'image/png', size: 4, width: 2, height: 2 },
    },
  ],
})

const viewed = (n: number): EventDraft[] => [called({ n, name: 'read' }), pictured(n)]

const lineOf = (entry: TranscriptEntry): string => {
  if (entry.kind === EEntryKind.ToolsRan) {
    return `tools ${entry.run.calls.map((call) => call.callId.replace('call-', '')).join(',')}`
  }
  return entry.kind === EEntryKind.ModelThought ? `thought ${entry.text}` : entry.kind
}

const linesOf = (args: { drafts: readonly EventDraft[]; thinking?: EThinkingVisibility }) =>
  deriveTranscript({
    events: log(args.drafts),
    signals: [],
    thinking: args.thinking ?? EThinkingVisibility.Keep,
  }).entries.map(lineOf)

describe('work around a rotation', () => {
  it('keeps the calls after the divider below it', () => {
    expect(linesOf({ drafts: [...ran(1), rotated(), ...ran(2)] })).toEqual([
      'tools 1',
      EEntryKind.Rotated,
      'tools 2',
    ])
  })

  it('ends the run at a rotation that waits for sub-agents', () => {
    const pending: EventDraft = {
      type: 'rotation-pending',
      agents: [{ agentId: toThreadId('thread-sub-agent') }],
    }

    expect(toolRuns(log([...ran(1), pending, ...ran(2)]))).toHaveLength(2)
  })
})

describe('work around pictures', () => {
  it('keeps the calls before and after a picture in one run', () => {
    expect(
      linesOf({ drafts: [...ran(1), ...viewed(2), thinking('looks right'), ...ran(3)] }),
    ).toEqual(['tools 1,2,3', 'thought looks right'])
  })

  it('keeps a call still running in the run of a picture of the same step', () => {
    const drafts = [called({ n: 1, name: 'read' }), called({ n: 2, name: 'bash' }), pictured(1)]

    expect(linesOf({ drafts })).toEqual(['tools 1,2'])
  })
})
