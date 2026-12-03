import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase, EServiceStatus } from '@dltech/atlas-core'
import type { ServiceRow } from '@dltech/atlas-plugin-services/core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { podAsleepOf, serviceNameOf, servicePausedOf } from '../service-row-model'

const rowOf = (overrides: Partial<ServiceRow>): ServiceRow => ({
  serviceId: 'svc-1',
  command: 'bun run dev --port 3000',
  status: EServiceStatus.Running,
  ready: true,
  changedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

describe('serviceNameOf', () => {
  it('prefers the trimmed name', () => {
    expect(serviceNameOf(rowOf({ name: ' web ' }))).toBe('web')
  })

  it('falls back to the first word of the command, then the id', () => {
    expect(serviceNameOf(rowOf({}))).toBe('bun')
    expect(serviceNameOf(rowOf({ command: ' ' }))).toBe('svc-1')
  })
})

describe('podAsleepOf', () => {
  it('is true only for the asleep phase', () => {
    const status = (phase: EPodPowerPhase) =>
      ({ pod: { power: { phase } } }) as unknown as SessionStatusOutput
    expect(podAsleepOf(status(EPodPowerPhase.Asleep))).toBe(true)
    expect(podAsleepOf(status(EPodPowerPhase.Running))).toBe(false)
    expect(podAsleepOf(undefined)).toBe(false)
  })
})

describe('servicePausedOf', () => {
  it('pauses a running service while the pod sleeps', () => {
    expect(servicePausedOf({ row: rowOf({}), asleep: true })).toBe(true)
    expect(servicePausedOf({ row: rowOf({}), asleep: false })).toBe(false)
    expect(servicePausedOf({ row: rowOf({ status: EServiceStatus.Exited }), asleep: true })).toBe(
      false,
    )
  })
})
