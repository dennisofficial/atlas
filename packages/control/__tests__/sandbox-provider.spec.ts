import { describe, expect, it } from 'bun:test'
import { ESandboxProvider } from '@dltech/atlas-protocol'

import { sandboxProviderOfStored } from '../src/sandbox-provider'

describe('sandboxProviderOfStored', () => {
  it('keeps a provider the enum still names', () => {
    expect(sandboxProviderOfStored('agent37')).toBe(ESandboxProvider.Agent37)
  })

  it('reads the removed vercel provider of an archived session as Agent37', () => {
    expect(sandboxProviderOfStored('vercel')).toBe(ESandboxProvider.Agent37)
  })
})
