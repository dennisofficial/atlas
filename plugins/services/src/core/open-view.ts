import {
  lostServiceOf,
  serviceLifecycleKind,
  stepOpenLifecycles,
  type Event,
  type EventOfType,
  type PluginViewFold,
  type ServiceLifecycle,
} from '@dltech/atlas-core'

export const OPEN_SERVICES_VIEW = 'services.open'

export type OpenServicesState = readonly EventOfType<'service-started'>[]

export const openServicesView: PluginViewFold<OpenServicesState> = {
  name: OPEN_SERVICES_VIEW,
  version: 1,
  initial: [],
  fold: (state, event) =>
    stepOpenLifecycles({ open: state, event: event as Event, kind: serviceLifecycleKind }),
}

export const lostServicesIn = (state: OpenServicesState): ServiceLifecycle[] =>
  state.map(lostServiceOf)
