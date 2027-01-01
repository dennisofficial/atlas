import { describe, expect, it } from 'bun:test'

import { EResourceState } from '../../settings/api-resource-state'
import { EFactoryPage, factoryPageOf } from '../factory-page-state'

describe('what a factory page shows', () => {
  it('waits for the first answer', () => {
    expect(factoryPageOf({ loaded: null, state: EResourceState.Loading })).toBe(
      EFactoryPage.Loading,
    )
    expect(factoryPageOf({ loaded: null, state: EResourceState.Ready })).toBe(EFactoryPage.Loading)
  })

  it('says the first load failed', () => {
    expect(factoryPageOf({ loaded: null, state: EResourceState.Failed })).toBe(EFactoryPage.Failed)
  })

  it('says the API is older than the app', () => {
    expect(factoryPageOf({ loaded: { supported: false }, state: EResourceState.Ready })).toBe(
      EFactoryPage.Unsupported,
    )
  })

  it('keeps what it has while it reads again or after a lost connection', () => {
    const loaded = { supported: true as const, data: 1 }
    expect(factoryPageOf({ loaded, state: EResourceState.Loading })).toBe(EFactoryPage.Ready)
    expect(factoryPageOf({ loaded, state: EResourceState.Failed })).toBe(EFactoryPage.Ready)
  })
})
