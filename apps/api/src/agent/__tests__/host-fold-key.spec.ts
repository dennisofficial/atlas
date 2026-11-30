import { describe, expect, it } from 'bun:test'

import { foldKeyOf, type PluginViewFold } from '@dltech/atlas-core'

import { hostFoldVersionOf } from '../host-fold-version'
import { registeredHostViews } from '../registered-plugins'
import { productionHostViews } from '../testing/production-host-views'

const without = (view: PluginViewFold): PluginViewFold[] =>
  productionHostViews.filter((each) => each !== view)

describe('the fold key of the registered host views', () => {
  it('computes in well under 100 ms', () => {
    const key = hostFoldVersionOf(productionHostViews)
    const runs = Array.from({ length: 5 }, () => {
      const begun = performance.now()
      foldKeyOf({ views: productionHostViews })
      return performance.now() - begun
    })
    console.info(
      `fold key of ${key.length} characters, best of 5: ${Math.min(...runs).toFixed(1)} ms`,
    )
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(Math.min(...runs)).toBeLessThan(100)
  })

  it('is the same with the pure hash and the node hash', () => {
    expect(foldKeyOf({ views: productionHostViews })).toBe(hostFoldVersionOf(productionHostViews))
  })

  it('differs from the key of views that announce nothing, so the announced resources are in it', () => {
    expect(hostFoldVersionOf(registeredHostViews)).not.toBe(hostFoldVersionOf(productionHostViews))
  })

  it.each(productionHostViews.map((view) => [view.name, view] as const))(
    'moves when the %s view is left out, so the corpus or its probes exercise it',
    (_name, view) => {
      expect(foldKeyOf({ views: without(view) })).not.toBe(
        foldKeyOf({ views: productionHostViews }),
      )
    },
  )
})
