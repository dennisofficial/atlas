import { ECommandEntryKind, ECommandGroup, ECommandSource } from '@dltech/atlas-commands'
import { testRender } from '@opentui/react/test-utils'
import { expect, test } from 'bun:test'

import { teardown } from '../../ui/markdown/__tests__/harness'
import { glyph } from '../../ui/theme'
import { SlashMenu } from '../slash-menu-view'

test('the slash menu scrolls eight rows and marks the selected command', async () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({
    name: `row-${index}`,
    summary: 'test command',
    group: ECommandGroup.Context,
    kind: ECommandEntryKind.Command,
    source: ECommandSource.Builtin,
  }))
  const state = { query: '', index: 9, rows }
  const setup = await testRender(<SlashMenu width={80} state={state} onSelect={() => {}} />, {
    width: 80,
    height: 16,
  })
  try {
    await setup.flush()
    const frame = setup.captureCharFrame()
    expect(frame.match(/\/row-\d+/g)).toEqual([
      '/row-2',
      '/row-3',
      '/row-4',
      '/row-5',
      '/row-6',
      '/row-7',
      '/row-8',
      '/row-9',
    ])
    expect(frame).toContain(`${glyph.selected} /row-9`)
  } finally {
    await teardown(setup)
  }
})
