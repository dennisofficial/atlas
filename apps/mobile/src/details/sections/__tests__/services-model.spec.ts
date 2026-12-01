import { describe, expect, it } from 'bun:test'

import { EServiceStatus } from '@dltech/atlas-core'
import type { PreviewItem } from '@dltech/atlas-plugin-services/client'
import type { ServiceRow } from '@dltech/atlas-plugin-services/core'
import { POD_PARKED_MESSAGE } from '@dltech/atlas-protocol'

import {
  EServiceDot,
  liveServicesOf,
  serviceLogFailureTextOf,
  serviceLogTextOf,
  serviceRowViewOf,
} from '../services-model'

const rowOf = (overrides: Partial<ServiceRow>): ServiceRow => ({
  serviceId: 'svc-1',
  name: 'web',
  command: 'bun dev',
  port: 3000,
  status: EServiceStatus.Running,
  ready: true,
  changedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

const preview: PreviewItem = { serviceId: 'svc-1', label: 'web', port: 3000, url: 'https://p' }

describe('serviceRowViewOf', () => {
  it('shows a running service with its port, actions and preview', () => {
    expect(serviceRowViewOf({ row: rowOf({}), asleep: false, previews: [preview] })).toEqual({
      serviceId: 'svc-1',
      name: 'web',
      port: ':3000',
      dot: EServiceDot.Running,
      paused: false,
      canAct: true,
      preview,
    })
  })

  it('pauses a running service while the pod sleeps and withholds actions', () => {
    const view = serviceRowViewOf({ row: rowOf({}), asleep: true, previews: [] })
    expect(view).toMatchObject({ dot: EServiceDot.Paused, paused: true, canAct: false })
    expect(view.preview).toBeUndefined()
  })

  it('does not repeat the port when the name already is the port', () => {
    const view = serviceRowViewOf({ row: rowOf({ name: ':3000' }), asleep: false, previews: [] })
    expect(view.port).toBeUndefined()
  })

  it('dots exited and killed services and gives them no actions', () => {
    const exited = serviceRowViewOf({
      row: rowOf({ status: EServiceStatus.Exited }),
      asleep: false,
      previews: [],
    })
    const killed = serviceRowViewOf({
      row: rowOf({ status: EServiceStatus.Killed }),
      asleep: false,
      previews: [],
    })
    expect(exited).toMatchObject({ dot: EServiceDot.Exited, canAct: false })
    expect(killed).toMatchObject({ dot: EServiceDot.Killed, canAct: false })
  })
})

describe('liveServicesOf', () => {
  it('keys each service view and command by service id', () => {
    const rows = [rowOf({}), rowOf({ serviceId: 'svc-2', name: 'api', command: 'bun api' })]
    const live = liveServicesOf({ rows, asleep: false, previews: [preview] })
    expect(Object.keys(live)).toEqual(['svc-1', 'svc-2'])
    expect(live['svc-1']?.view.preview).toEqual(preview)
    expect(live['svc-2']).toMatchObject({ command: 'bun api', view: { name: 'api' } })
  })

  it('pauses every service while the pod sleeps', () => {
    const live = liveServicesOf({ rows: [rowOf({})], asleep: true, previews: [] })
    expect(live['svc-1']?.view).toMatchObject({ paused: true, canAct: false })
  })
})

describe('service log text', () => {
  it('explains a parked pod and any other failure', () => {
    expect(serviceLogFailureTextOf(new Error(POD_PARKED_MESSAGE))).toBe(
      'The pod is asleep. Wake it to read the log.',
    )
    expect(serviceLogFailureTextOf(new Error('boom'))).toBe('The log is unavailable.')
    expect(serviceLogFailureTextOf('boom')).toBe('The log is unavailable.')
  })

  it('names an empty log', () => {
    expect(serviceLogTextOf('')).toBe('No output yet')
    expect(serviceLogTextOf('ready')).toBe('ready')
  })
})
