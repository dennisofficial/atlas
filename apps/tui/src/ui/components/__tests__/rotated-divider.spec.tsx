import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React, { act, useState } from 'react'

import { grammarsReady, teardown } from '../../markdown/__tests__/harness'
import { RotatedDivider } from '../rotated-divider'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

await grammarsReady()

const WIDTH = 60

const HEIGHT = 24

const LABEL = 'context rotated here'

const HANDOFF = [
  '## Handoff',
  '',
  'The lint pass failed on **two files**.',
  '',
  '- `theme.ts`',
  '- the palette',
].join('\n')

const INSTRUCTIONS = 'keep the migration notes'

type Setup = Awaited<ReturnType<typeof testRender>>

function Toggling(props: { instructions?: string }): React.ReactNode {
  const [expanded, setExpanded] = useState(false)
  return (
    <box flexDirection="column" width={WIDTH} height={HEIGHT}>
      <RotatedDivider
        width={WIDTH}
        text={LABEL}
        handoff={HANDOFF}
        {...(props.instructions === undefined ? {} : { instructions: props.instructions })}
        expanded={expanded}
        onToggle={() => setExpanded((current) => !current)}
      />
    </box>
  )
}

async function mount(instructions?: string): Promise<Setup> {
  const setup = await testRender(
    <Toggling {...(instructions === undefined ? {} : { instructions })} />,
    { width: WIDTH, height: HEIGHT },
  )
  await setup.flush()
  return setup
}

async function toggleLabel(setup: Setup): Promise<void> {
  const rows = setup.captureCharFrame().split('\n')
  const row = rows.findIndex((line) => line.includes(LABEL))
  expect(row).toBeGreaterThanOrEqual(0)
  const column = (rows[row] ?? '').indexOf(LABEL)
  await act(async () => {
    await setup.mockMouse.click(column + 1, row)
  })
  await setup.flush()
}

describe('the rotated divider', () => {
  it('shows the divider alone until it is clicked', async () => {
    const setup = await mount()

    try {
      const frame = setup.captureCharFrame()
      expect(frame).toContain(LABEL)
      expect(frame).toContain('↵ brief')
      expect(frame).not.toContain('Handoff')
      expect(frame).not.toContain('## ')
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('renders the brief as markdown once opened', async () => {
    const setup = await mount()

    try {
      await toggleLabel(setup)

      const frame = setup.captureCharFrame()
      expect(frame).toContain('Handoff')
      expect(frame).not.toContain('## Handoff')
      expect(frame).toContain('The lint pass failed on two files.')
      expect(frame).not.toContain('**')
      expect(frame).toContain('theme.ts')
      expect(frame).not.toContain('`theme.ts`')
      expect(frame).not.toContain('↵ brief')
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('puts the instructions above the brief under their own label', async () => {
    const setup = await mount(INSTRUCTIONS)

    try {
      await toggleLabel(setup)

      const rows = setup.captureCharFrame().split('\n')
      const label = rows.findIndex((line) => line.includes('Your instructions'))
      const instructions = rows.findIndex((line) => line.includes(INSTRUCTIONS))
      const brief = rows.findIndex((line) => line.trim() === 'Handoff')

      expect(label).toBeGreaterThanOrEqual(0)
      expect(instructions).toBeGreaterThan(label)
      expect(brief).toBeGreaterThan(instructions)
      expect(rows.slice(instructions + 1, brief).some((line) => /^─{20,}$/.test(line.trim()))).toBe(
        true,
      )
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
