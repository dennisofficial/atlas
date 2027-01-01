import { describe, expect, it } from 'bun:test'

import { ATLAS_TESTING_ENV } from '@dltech/atlas-core'

import { ATLAS_TELEMETRY_ENV, telemetryEnabled } from '../telemetry-policy'

describe('telemetryEnabled', () => {
  it('is on for a plain production environment', () => {
    expect(telemetryEnabled({ env: {} })).toBe(true)
  })

  it('is off under the repo test-runner signal', () => {
    expect(telemetryEnabled({ env: { [ATLAS_TESTING_ENV]: '1' } })).toBe(false)
    expect(telemetryEnabled({ env: { NODE_ENV: 'test' } })).toBe(false)
  })

  it('is off for a server that no deploy started', () => {
    expect(telemetryEnabled({ env: {}, deployed: false })).toBe(false)
  })

  it('honours an explicit opt-in on a server that no deploy started', () => {
    expect(telemetryEnabled({ env: { [ATLAS_TELEMETRY_ENV]: '1' }, deployed: false })).toBe(true)
  })

  it('honours an explicit opt-out in production', () => {
    expect(telemetryEnabled({ env: { [ATLAS_TELEMETRY_ENV]: '0' }, deployed: true })).toBe(false)
  })

  it('honours an explicit opt-in under the test runner', () => {
    expect(
      telemetryEnabled({ env: { [ATLAS_TESTING_ENV]: '1', [ATLAS_TELEMETRY_ENV]: '1' } }),
    ).toBe(true)
    expect(telemetryEnabled({ env: { NODE_ENV: 'test', [ATLAS_TELEMETRY_ENV]: '1' } })).toBe(true)
  })
})
