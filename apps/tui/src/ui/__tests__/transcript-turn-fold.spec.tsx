import { describe, expect, it } from 'bun:test'
import { act } from 'react'
import { testRender } from '@opentui/react/test-utils'

import { toCallId } from '@dltech/atlas-core'
import {
  EAuthor,
  ECallState,
  EEntryKind,
  type TranscriptEntry,
  type TranscriptModel,
  toolsRanEntry,
  type ToolCall,
} from '../../store'

import { grammarsReady, teardown } from '../markdown/__tests__/harness'
import { drawn, frameOf, transcript } from './transcript-fixture'

const WIDTH = 80

const CLICK_HEIGHT = 60

const INTERIM = 'Reading the rest.'

const FAILED_PATH = 'src/store/turn-folds.ts'

const operatorSaid = (key: string, flags: { steer?: boolean } = {}): TranscriptEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key,
  text: key,
  said: [key],
  steer: flags.steer ?? false,
  skills: [],
  files: [],
  attachments: [],
})

const thought = (key: string, flags: { interrupted?: boolean } = {}): TranscriptEntry => ({
  kind: EEntryKind.ModelThought,
  author: EAuthor.Model,
  key,
  text: key,
  streaming: false,
  heldOpen: false,
  interrupted: flags.interrupted ?? false,
})

const said = (key: string, text = key): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text,
  streaming: false,
  interrupted: false,
  muted: false,
})

const call = (args: {
  id: string
  name: string
  input?: Record<string, unknown>
  state?: ECallState
  from?: number
  to?: number
}): ToolCall => ({
  callId: toCallId(args.id),
  name: args.name,
  input: args.input ?? {},
  output: null,
  modelText: '',
  state: args.state ?? ECallState.Ok,
  note: null,
  at:
    args.from === undefined
      ? null
      : new Date(Date.UTC(2026, 11, 14, 12, 0, args.from)).toISOString(),
  settledAt:
    args.to === undefined ? null : new Date(Date.UTC(2026, 11, 14, 12, 0, args.to)).toISOString(),
  attachments: [],
})

const tools = (key: string, calls: readonly ToolCall[]): TranscriptEntry =>
  toolsRanEntry({ key, openedBy: calls[0]?.callId ?? toCallId(key), calls })

const turnEnded = (over: { interrupted?: boolean } = {}): TranscriptEntry => ({
  kind: EEntryKind.TurnEnded,
  author: EAuthor.Model,
  key: 'turn-1',
  text: '',
  durationMs: 12_000,
  outputTokens: 0,
  endedAt: '2026-12-14T12:01:00.000Z',
  interrupted: over.interrupted ?? false,
})

const model = (entries: TranscriptEntry[]): TranscriptModel => ({
  entries,
  isEmpty: false,
  streaming: false,
  failure: null,
})

const WORK = call({
  id: 'c1',
  name: 'write',
  input: { path: 'src/store/turn-folds.ts', content: 'a\nb\nc' },
  from: 0,
  to: 5,
})

const SECOND = call({ id: 'c2', name: 'read', input: { path: 'a.ts' }, from: 20, to: 28 })

const STOPPED = model([
  operatorSaid('go'),
  thought('Looking at the store.'),
  tools('x1', [WORK]),
  said('t1', INTERIM),
  thought('Second pass.', { interrupted: true }),
  tools('x2', [SECOND]),
  turnEnded({ interrupted: true }),
])

const STEERED = model([
  operatorSaid('go'),
  thought('Looking at the store.'),
  tools('x1', [WORK]),
  said('t1', 'Done with that.'),
  operatorSaid('also the composer', { steer: true }),
  thought('Now the composer.'),
  tools('x2', [SECOND]),
  said('t2', 'Halfway through the composer.'),
  thought('The composer needs the draft hook.'),
  tools('x3', [call({ id: 'c3', name: 'read', input: { path: 'b.ts' }, from: 30, to: 34 })]),
  said('t3', 'Done with that too.'),
  turnEnded(),
])

const FAILED = model([
  operatorSaid('go'),
  thought('Writing the fold.'),
  tools('x1', [
    call({
      id: 'c1',
      name: 'write',
      input: { path: FAILED_PATH, content: 'a\nb' },
      state: ECallState.Failed,
    }),
  ]),
  said('t1', INTERIM),
  tools('x2', [SECOND]),
  said('t2', 'The write failed, so I read it instead.'),
  turnEnded(),
])

const rowOf = (frame: string, needle: string): number =>
  frame.split('\n').findIndex((row) => row.includes(needle))

await grammarsReady()

describe('a folded turn', () => {
  it('hides the work behind the label it folded to', async () => {
    const frame = await frameOf(transcript({ model: STOPPED, width: WIDTH }), WIDTH)

    expect(frame).toContain('You stopped after 28s')
    expect(frame).toContain('1 file +3')
    expect(frame).not.toContain(INTERIM)
    expect(frame).toContain('Stopped after 12s')
  })

  it('opens on a click and closes again on the next one', async () => {
    const setup = await testRender(
      <box flexDirection="column" width={WIDTH} height={CLICK_HEIGHT}>
        {transcript({ model: STOPPED, width: WIDTH })}
      </box>,
      { width: WIDTH, height: CLICK_HEIGHT },
    )
    try {
      const folded = await drawn(setup)
      expect(folded).toContain('▸ You stopped after 28s')
      expect(folded).not.toContain(INTERIM)

      await act(async () => {
        await setup.mockMouse.click(2, rowOf(folded, 'You stopped after'))
      })
      const opened = await drawn(setup)

      expect(opened).toContain(INTERIM)
      expect(opened).toContain('▾ You stopped after 28s')

      await act(async () => {
        await setup.mockMouse.click(2, rowOf(opened, 'You stopped after'))
      })
      const closed = await drawn(setup)

      expect(closed).toContain('▸ You stopped after 28s')
      expect(closed).not.toContain(INTERIM)
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('folds the run again from the line at its end', async () => {
    const setup = await testRender(
      <box flexDirection="column" width={WIDTH} height={CLICK_HEIGHT}>
        {transcript({ model: STOPPED, width: WIDTH })}
      </box>,
      { width: WIDTH, height: CLICK_HEIGHT },
    )
    try {
      const folded = await drawn(setup)
      expect(folded).not.toContain('Collapse run')

      await act(async () => {
        await setup.mockMouse.click(2, rowOf(folded, 'You stopped after'))
      })
      const opened = await drawn(setup)

      expect(opened).toContain('▴ Collapse run')

      await act(async () => {
        await setup.mockMouse.click(2, rowOf(opened, 'Collapse run'))
      })
      const closed = await drawn(setup)

      expect(closed).toContain('▸ You stopped after 28s')
      expect(closed).not.toContain(INTERIM)
      expect(closed).not.toContain('Collapse run')
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('splits a steered run into Worked and Continued', async () => {
    const frame = await frameOf(transcript({ model: STEERED, width: WIDTH }), WIDTH)

    expect(frame).toContain('▸ Worked for 5s')
    expect(frame).toContain('▸ Continued for')
  })

  it('keeps the failed call in the folded body', async () => {
    const frame = await frameOf(transcript({ model: FAILED, width: WIDTH }), WIDTH)

    expect(frame).toContain('▸ Worked for')
    expect(frame).toContain(FAILED_PATH)
    expect(frame).toContain('The write failed')
    expect(frame).not.toContain(INTERIM)
  })
})
