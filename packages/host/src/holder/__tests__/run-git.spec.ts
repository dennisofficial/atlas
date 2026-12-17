import type { ProcessPort } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { runGit } from '../checkouts/git'

const throwOnSpawn = (error: unknown): ProcessPort =>
  ({
    spawn: () => {
      throw error
    },
  }) as unknown as ProcessPort

describe('runGit', () => {
  it('reports a spawn that threw as the reason, with no Error prefix', async () => {
    const run = await runGit({
      processes: throwOnSpawn(new Error('boom')),
      cwd: '/tmp',
      argv: ['status'],
    })

    expect(run).toEqual({ ok: false, stdout: '', stderr: 'boom' })
  })

  it('reads a spawn that threw a value that is not an Error as the string it becomes', async () => {
    const run = await runGit({
      processes: throwOnSpawn({ message: 'nope' }),
      cwd: '/tmp',
      argv: ['status'],
    })

    expect(run).toEqual({ ok: false, stdout: '', stderr: '[object Object]' })
  })
})
