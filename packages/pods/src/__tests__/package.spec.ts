import { describe, expect, it } from 'bun:test'

import manifest from '../../package.json'

const PACKAGES_ABOVE_PODS = ['@dltech/atlas-agent', '@dltech/atlas-host']

describe('@dltech/atlas-pods boundaries', () => {
  it('provides sandboxes without the packages that run the loop in them', () => {
    const above = Object.keys(manifest.dependencies).filter((name) =>
      PACKAGES_ABOVE_PODS.includes(name),
    )

    expect(above).toEqual([])
  })
})
