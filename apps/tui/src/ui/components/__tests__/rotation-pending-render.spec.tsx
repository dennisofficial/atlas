import { testRender } from '@opentui/react/test-utils'
import { afterAll, expect, test } from 'bun:test'

import { EAuthor, EEntryKind, type TranscriptEntry } from '../../../store'
import { EntryView } from '../entry-view'

type Setup = Awaited<ReturnType<typeof testRender>>

const mounted: Setup[] = []

afterAll(() => {
  for (const setup of mounted) setup.renderer.destroy()
})

const pendingEntry = (): TranscriptEntry => ({
  kind: EEntryKind.RotationPending,
  author: EAuthor.Model,
  key: 'rotation-pending',
  text: 'context will rotate when 2 sub-agents finish',
})

test('the pending rotation is one quiet line', async () => {
  const setup = await testRender(
    <box flexDirection="column">
      <EntryView entry={pendingEntry()} width={90} />
    </box>,
    { width: 100, height: 20 },
  )
  mounted.push(setup)
  await setup.flush()

  expect(setup.captureCharFrame()).toContain('context will rotate when 2 sub-agents finish')
})
