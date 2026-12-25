import { describe, expect, it } from 'bun:test'

import manifest from '../../package.json'

const CLOUD_PACKAGES = [
  '@dltech/atlas-control',
  '@dltech/atlas-db',
  '@dltech/atlas-host',
  '@dltech/atlas-jobs',
  '@dltech/atlas-pods',
]

describe('@dltech/atlas-sdk boundaries', () => {
  it('never depends on a package that runs Atlas Cloud', () => {
    const declared = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })

    expect(declared.filter((name) => CLOUD_PACKAGES.includes(name))).toEqual([])
  })
})
