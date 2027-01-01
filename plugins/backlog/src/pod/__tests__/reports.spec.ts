import { describe, expect, it } from 'bun:test'
import { EBacklogState } from '@dltech/atlas-core'

import { fakeBacklog, invoke, itemRow, rig, textOf } from './support'

const basis = { commit: 'c4fe593f9', files: ['apps/web/src/theme.ts'] }

describe('reports and dropped items', () => {
  it('sends a report with an add and with an update', async () => {
    const fake = fakeBacklog()
    const { ctx } = rig(fake.port)
    await invoke({ ctx, input: { action: 'add', title: 'a', problem: 'b', report: '## All' } })
    await invoke({ ctx, input: { action: 'update', item: 12, report: '## More' } })

    expect(fake.calls).toMatchObject([
      { action: 'add', input: { report: '## All' } },
      { action: 'update', input: { number: 12, report: '## More' } },
    ])
  })

  it('sends what a drop depends on', async () => {
    const fake = fakeBacklog()
    const input = { action: 'update', item: 12, state: 'dropped', reason: 'by design', basis }
    await invoke({ ctx: rig(fake.port).ctx, input })

    expect(fake.calls).toMatchObject([
      { input: { to: { state: 'dropped', reason: 'by design', basis } } },
    ])
  })

  it('refuses a basis without a drop', async () => {
    const fake = fakeBacklog()
    const input = { action: 'update', item: 12, title: 'a', basis }
    const outcome = await invoke({ ctx: rig(fake.port).ctx, input })

    expect(textOf(outcome)).toContain('basis goes with state "dropped" only')
    expect(fake.calls).toEqual([])
  })

  it('shows the basis in the list, and the report only when it reads the item', async () => {
    const item = itemRow({
      state: EBacklogState.Dropped,
      reason: 'by design',
      basis,
      report: '## Every reader',
    })
    const { ctx } = rig(fakeBacklog({ item }).port)
    const listed = textOf(await invoke({ ctx, input: { action: 'list', query: 'retry' } }))
    const read = textOf(await invoke({ ctx, input: { action: 'read', item: 12 } }))

    expect(listed).toContain('dropped: by design | depends on: apps/web/src/theme.ts at c4fe593f9')
    expect(listed).not.toContain('Every reader')
    expect(read).toContain('The drop depends on: apps/web/src/theme.ts at c4fe593f9')
    expect(read).toEndWith('Report:\n## Every reader')
  })
})
