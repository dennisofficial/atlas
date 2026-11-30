import { lostServicesOf, type Event } from '@dltech/atlas-core'
import { foldedViewOf, listedByContext, viewLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  lostServicesIn,
  OPEN_SERVICES_VIEW,
  openServicesView,
  type OpenServicesState,
} from '../open-view'

const SERVICES = ['svc_1', 'svc_2', 'svc_3']
const BOOTS = [undefined, 'boot-a', 'boot-b']

const started = (serviceId: string, bootId: string | undefined) => ({
  type: 'service-started',
  serviceId,
  command: `serve ${serviceId}`,
  ...(bootId === undefined ? {} : { bootId }),
})

const ended = (serviceId: string, bootId: string | undefined, stage: string | undefined) => ({
  type: 'service-ended',
  serviceId,
  command: `serve ${serviceId}`,
  ...(bootId === undefined ? {} : { bootId }),
  ...(stage === undefined ? {} : { notice: { id: `n-${serviceId}`, stage } }),
})

const pool = SERVICES.flatMap((serviceId) =>
  BOOTS.flatMap((bootId) => [
    started(serviceId, bootId),
    ended(serviceId, bootId, undefined),
    ended(serviceId, bootId, 'delivered'),
  ]),
)

describe('the open services view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`lists the lost services the plugin context log lists, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 120, pool, edits: seed > 4 })
      const state = foldedViewOf<OpenServicesState>({
        views: [openServicesView],
        log,
        name: OPEN_SERVICES_VIEW,
      })
      const oracle = lostServicesOf(listedByContext(log) as readonly Event[])
      expect(lostServicesIn(state).map((service) => service.started.id)).toEqual(
        oracle.map((service) => service.started.id),
      )
      expect(lostServicesIn(state).map((service) => service.state)).toEqual(
        oracle.map((service) => service.state),
      )
    })
  }
})
