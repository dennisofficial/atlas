import { describe, expect, it } from 'bun:test'

import { EPinnedSlot } from '@dltech/atlas-core'

import { projectHeader } from '..'
import { fakeDaemon, file, personal, startTurn, turn } from './support'

const descentDraftsOf = (events: readonly { type: string }[]) =>
  events.flatMap((event) =>
    'slot' in event &&
    event.slot === EPinnedSlot.Instructions &&
    'key' in event &&
    'content' in event
      ? [{ key: event.key, content: event.content }]
      : [],
  )

describe('the instructions descent as pinned context', () => {
  it('records each block under its own key, and only a changed block again', async () => {
    const daemon = fakeDaemon({
      '/repo': { kind: 'dir' },
      '/repo/.git': { kind: 'dir' },
      '/repo/AGENTS.md': file('first edition'),
    })
    const options = personal('be brief')

    await startTurn({ ctx: daemon.ctx, options, projectDirectory: '/repo' })
    const node = daemon.nodes['/repo/AGENTS.md']
    if (node?.kind === 'file') node.text = 'second edition'
    await startTurn({ ctx: daemon.ctx, options, projectDirectory: '/repo' })

    expect(descentDraftsOf(daemon.events).map((draft) => draft.key)).toEqual([
      'personal',
      '/repo/AGENTS.md',
      '/repo/AGENTS.md',
    ])
  })

  it('retires a block whose file went away with an empty version', async () => {
    const daemon = fakeDaemon({
      '/repo': { kind: 'dir' },
      '/repo/.git': { kind: 'dir' },
      '/repo/AGENTS.md': file('root rules'),
    })
    const options = personal(null)

    await turn({ ctx: daemon.ctx, options, projectDirectory: '/repo' })
    delete daemon.nodes['/repo/AGENTS.md']
    const blocks = await turn({ ctx: daemon.ctx, options, projectDirectory: '/repo' })

    expect(descentDraftsOf(daemon.events)).toEqual([
      { key: '/repo/AGENTS.md', content: `${projectHeader('/repo/AGENTS.md')}\n\nroot rules` },
      { key: '/repo/AGENTS.md', content: '' },
    ])
    expect(blocks).toEqual([])
  })
})
