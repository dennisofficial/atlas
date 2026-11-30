import { readdirSync, readFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'bun:test'

import { atlasHomeFrom } from '@dltech/atlas-core'

describe('the tui spec home preload', () => {
  it('points the Atlas home core resolves at an empty directory under the temp dir', () => {
    const home = atlasHomeFrom({ env: process.env, home: homedir(), tempDirs: [tmpdir()] })

    expect(home.startsWith(join(tmpdir(), 'atlas-tui-spec-home-'))).toBe(true)
    expect(readdirSync(home)).toEqual([])
  })

  it('imports no workspace package, so a core edit leaves the tui spec cache key alone', () => {
    const source = readFileSync(join(import.meta.dir, 'test-home-setup.ts'), 'utf8')

    expect(source).not.toMatch(/from ['"]@dltech\//)
  })
})
