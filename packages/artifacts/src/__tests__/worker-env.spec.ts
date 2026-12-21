import { describe, expect, it } from 'bun:test'

import { artifactWorkerEnvHash, artifactWorkerIdOf } from '../worker-env'

const names = ['AI_GATEWAY_API_KEY', 'CLAUDE_TOKEN']

describe('artifactWorkerEnvHash', () => {
  it('is stable for the same values', () => {
    const values = { AI_GATEWAY_API_KEY: 'gw', CLAUDE_TOKEN: 'claude' }
    expect(artifactWorkerEnvHash({ names, values })).toBe(
      artifactWorkerEnvHash({ names: [...names].reverse(), values: { ...values } }),
    )
  })

  it('changes when a value changes', () => {
    const before = artifactWorkerEnvHash({ names, values: { AI_GATEWAY_API_KEY: 'gw' } })
    const after = artifactWorkerEnvHash({ names, values: { AI_GATEWAY_API_KEY: 'gw-2' } })
    expect(before).not.toBe(after)
  })

  it('changes when a value disappears', () => {
    const present = artifactWorkerEnvHash({ names, values: { CLAUDE_TOKEN: 'claude' } })
    const absent = artifactWorkerEnvHash({ names, values: {} })
    expect(present).not.toBe(absent)
  })

  it('is an eight-character hex digest', () => {
    expect(artifactWorkerEnvHash({ names, values: {} })).toMatch(/^[0-9a-f]{8}$/)
  })
})

describe('artifactWorkerIdOf', () => {
  it('keeps the version id when no env is declared', () => {
    expect(artifactWorkerIdOf({ subdomain: 'sub1', version: 3 })).toBe('sub1:v3')
  })

  it('adds the env hash when there is one', () => {
    expect(artifactWorkerIdOf({ subdomain: 'sub1', version: 3, envHash: 'deadbeef' })).toBe(
      'sub1:v3:deadbeef',
    )
  })
})
