import { describe, expect, it } from 'bun:test'

import { EContextSlot } from '@dltech/atlas-core'

import { fakeDaemon, file, personal, touch, turn } from './support'

const daemonWithAdditionalRepo = () => {
  const daemon = fakeDaemon({
    '/w/repo': { kind: 'dir' },
    '/w/repo/.git': { kind: 'dir' },
    '/w/repo/AGENTS.md': file('repo rules'),
    '/w/api': { kind: 'dir' },
    '/w/api/.git': { kind: 'dir' },
    '/w/api/AGENTS.md': file('api rules'),
    '/w/api/src': { kind: 'dir' },
    '/w/api/src/AGENTS.md': file('api src rules'),
    '/w/other/AGENTS.md': file('other rules'),
  })
  daemon.ctx.additionalRepoDirectories = ['/w/api']
  return daemon
}

const nested = (args: { key: string; content: string }) => ({
  type: 'context-loaded' as const,
  slot: EContextSlot.NestedInstructions,
  key: args.key,
  content: args.content,
})

describe('instructions of an additional repository', () => {
  it('loads the AGENTS.md chain of an additional repository when a tool reads inside it', async () => {
    const daemon = daemonWithAdditionalRepo()
    await turn({ ctx: daemon.ctx, options: personal(null), projectDirectory: '/w/repo' })

    expect(await touch({ daemon, name: 'read', input: { path: '/w/api/src/main.ts' } })).toEqual([
      nested({ key: '/w/api/AGENTS.md', content: 'api rules' }),
      nested({ key: '/w/api/src/AGENTS.md', content: 'api src rules' }),
    ])
  })

  it('does not load the same instructions twice', async () => {
    const daemon = daemonWithAdditionalRepo()
    await touch({ daemon, name: 'read', input: { path: '/w/api/src/main.ts' } })

    expect(await touch({ daemon, name: 'read', input: { path: '/w/api/src/other.ts' } })).toEqual(
      [],
    )
  })

  it('ignores a directory that is not an additional repository', async () => {
    const daemon = daemonWithAdditionalRepo()

    expect(await touch({ daemon, name: 'read', input: { path: '/w/other/x.ts' } })).toEqual([])
  })

  it('loads nothing extra when the project has no additional repositories', async () => {
    const daemon = daemonWithAdditionalRepo()
    daemon.ctx.additionalRepoDirectories = undefined

    expect(await touch({ daemon, name: 'read', input: { path: '/w/api/src/main.ts' } })).toEqual([])
  })
})
