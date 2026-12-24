import { describe, expect, it } from 'bun:test'

import manifest from '../../package.json'

describe('@dltech/atlas-tools boundaries', () => {
  it('depends only on the contracts, never on a package that runs a sandbox', () => {
    const atlasDependencies = Object.keys(manifest.dependencies).filter((name) =>
      name.startsWith('@dltech/'),
    )

    expect(atlasDependencies).toEqual(['@dltech/atlas-core', '@dltech/atlas-protocol'])
  })
})
