import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React, { act } from 'react'

import { clocked, said } from '@dltech/atlas-client/transcript-tool-fixture'

import { deriveTranscript } from '../../store'
import { Transcript } from '../components/transcript'
import { grammarsReady, teardown } from '../markdown/__tests__/harness'
import { CWD, drawn, FIRST_ASK, HEIGHT, NOW, RAILED } from './transcript-fixture'

await grammarsReady()

const WIDTH = 80

const SLAB_ROWS = 12

const TICK = /^[━─] /

const AT = '2026-08-26T12:00:00.000Z'

const LONG_ASK = Array.from(
  { length: 30 },
  (_, index) => `sentence ${index + 1} of the message that has to be cut`,
).join(' ')

const LONG_ASKED = deriveTranscript({
  events: clocked([
    { draft: { type: 'user-said' as const, text: LONG_ASK }, at: AT },
    { draft: said('a short reply'), at: AT },
    { draft: { type: 'user-said' as const, text: 'a second message' }, at: AT },
    { draft: said('another reply'), at: AT },
  ]),
  signals: [],
})

type Setup = Awaited<ReturnType<typeof testRender>>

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

const tickRows = (frame: string): number[] =>
  frame.split('\n').flatMap((row, index) => (TICK.test(row) ? [index] : []))

const firstRows = (frame: string, count: number): string =>
  frame.split('\n').slice(0, count).join('\n')

const hover = async (setup: Setup, row: number): Promise<void> => {
  await act(async () => {
    await setup.mockMouse.moveTo(0, row)
  })
  await setup.flush()
}

describe('the transcript rail preview', () => {
  it('shows the whole message, cut to ten rows with an ellipsis', async () => {
    const setup = await mount(<Transcript model={LONG_ASKED} width={WIDTH} now={NOW} cwd={CWD} />)

    try {
      const [first] = tickRows(setup.captureCharFrame())
      expect(first).toBe(0)

      await hover(setup, first ?? 0)

      const slab = firstRows(setup.captureCharFrame(), SLAB_ROWS)
      expect(slab).toContain('sentence 1 of the message')
      expect(slab).toContain('…')
      expect(slab).not.toContain('sentence 30 of the message')
    } finally {
      await teardown(setup)
    }
  }, 60_000)

  it('shows a short message whole', async () => {
    const setup = await mount(<Transcript model={RAILED} width={WIDTH} now={NOW} cwd={CWD} />)

    try {
      const [first] = tickRows(setup.captureCharFrame())
      await hover(setup, first ?? 0)

      const frame = setup.captureCharFrame()
      expect(frame).toContain(FIRST_ASK)
      expect(frame).not.toContain('…')
    } finally {
      await teardown(setup)
    }
  }, 60_000)
})
