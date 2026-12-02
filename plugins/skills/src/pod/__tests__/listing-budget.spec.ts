import { describe, expect, it } from 'bun:test'

import { SKILL_LISTING_HEADING } from '../listing'
import { fakeCloud, fakeDaemon, skillDir, step, turn } from './support'

const SIXTEEN_KIB = 16 * 1024
const SKILL_COUNT = 40

const wordyRepoTree = () => {
  const tree: Record<string, { kind: 'dir' } | { kind: 'file'; text: string }> = {
    '/repo': { kind: 'dir' },
    '/repo/.git': { kind: 'dir' },
    '/repo/.agents': { kind: 'dir' },
    '/repo/.agents/skills': { kind: 'dir' },
  }
  for (let at = 0; at < SKILL_COUNT; at += 1) {
    const name = `wordy-${at}`
    tree[`/repo/.agents/skills/${name}`] = { kind: 'dir' }
    tree[`/repo/.agents/skills/${name}/SKILL.md`] = {
      kind: 'file',
      text: skillDir(name, 'body', `when_to_use: ${'w'.repeat(1000)}\n`),
    }
  }
  return tree
}

describe('the skills listing budget', () => {
  it('fills the system prompt listing up to 16 KiB and no further', async () => {
    const daemon = fakeDaemon(wordyRepoTree())
    const cloud = fakeCloud({ entries: [] })
    await turn({ ctx: daemon.ctx, cloud })

    const blocks = await step({ ctx: daemon.ctx, cloud })
    const listing = blocks.find((block) => block.startsWith(SKILL_LISTING_HEADING)) ?? ''
    const rendered = listing.slice(`${SKILL_LISTING_HEADING}\n`.length)

    expect(rendered).toContain('- wordy-39: does wordy-39')
    expect(rendered.length).toBeLessThanOrEqual(SIXTEEN_KIB)
    expect(rendered.length).toBeGreaterThan(SIXTEEN_KIB - 200)
  })
})
