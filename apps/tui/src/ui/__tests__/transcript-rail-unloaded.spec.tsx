import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React, { act, useMemo, useState } from 'react'

import { promptMarkOf, type RecordEvent, type RecordEventBody } from '@dltech/atlas-core'
import { transcriptEventsOf } from '@dltech/atlas-client/stream'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import { deriveTranscript } from '../../store'
import { Transcript } from '../components/transcript'
import { grammarsReady, teardown } from '../markdown/__tests__/harness'
import { railMarksOf } from '../rail-marks'
import { CWD, drawn, HEIGHT, NOW } from './transcript-fixture'
import { frameWhen } from './waiting'

await grammarsReady()

const WIDTH = 80

const TICK = /^[━─] /

const filler = (word: string): string =>
  Array.from({ length: 30 }, (_, line) => `${word} line ${line}`).join('\n\n')

const bodiesOf = (index: number): RecordEventBody[] => [
  { type: 'user-said', text: `ask ${index}` },
  { type: 'assistant-said', parts: [{ type: 'text', text: filler(`reply ${index}`) }] },
]

const EVENTS = mintEvents({
  bodies: Array.from({ length: 5 }, (_, index) => bodiesOf(index + 1)).flat(),
})

const PROMPTS = EVENTS.flatMap((event) => promptMarkOf(event) ?? [])

const WINDOW = EVENTS.slice(-2)

type Setup = Awaited<ReturnType<typeof testRender>>

const tickRows = (frame: string): number[] =>
  frame.split('\n').flatMap((row, index) => (TICK.test(row) ? [index] : []))

function Revealing(props: { calls: number[] }): React.ReactNode {
  const [events, setEvents] = useState<readonly RecordEvent[]>(WINDOW)
  const model = useMemo(
    () => deriveTranscript({ events: transcriptEventsOf(events), signals: [] }),
    [events],
  )
  const marks = useMemo(
    () => railMarksOf({ prompts: PROMPTS, entries: model.entries, events }),
    [model.entries, events],
  )
  const handleLoadThrough = async (seq: number): Promise<number> => {
    props.calls.push(seq)
    setEvents(EVENTS)
    return EVENTS.length
  }

  return (
    <Transcript
      model={model}
      width={WIDTH}
      now={NOW}
      cwd={CWD}
      marks={marks}
      onLoadThrough={handleLoadThrough}
    />
  )
}

const mount = async (node: React.ReactNode): Promise<Setup> => {
  const setup = await testRender(
    <box flexDirection="column" width={WIDTH} height={HEIGHT}>
      {node}
    </box>,
    { width: WIDTH, height: HEIGHT },
  )
  await drawn(setup)
  return setup
}

describe('the rail over a whole session', () => {
  it('shows every operator message, not only the ones the window holds', async () => {
    const setup = await mount(<Revealing calls={[]} />)

    try {
      expect(tickRows(setup.captureCharFrame())).toHaveLength(PROMPTS.length)
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('loads through to a message the window does not hold, then jumps to it', async () => {
    const calls: number[] = []
    const setup = await mount(<Revealing calls={calls} />)

    try {
      const [top] = tickRows(setup.captureCharFrame())
      expect(top).toBe(0)

      await act(async () => {
        await setup.mockMouse.click(0, top ?? 0)
        await setup.flush()
      })
      const landed = await frameWhen({
        setup,
        holds: (frame) => frame.includes('ask 1'),
        describe: 'the first message, loaded through and jumped to',
      })

      expect(calls).toEqual([PROMPTS[0]?.seq ?? 0])
      expect(landed.split('\n').slice(0, 3).join('\n')).toContain('ask 1')
    } finally {
      await teardown(setup)
    }
  }, 60_000)
})
