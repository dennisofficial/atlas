import {
  lostShellOf,
  shellLifecycleKind,
  stepOpenLifecycles,
  type Event,
  type EventOfType,
  type PluginViewFold,
  type ShellLifecycle,
} from '@dltech/atlas-core'

export const OPEN_SHELLS_VIEW = 'shells.open'

export type OpenShellsState = readonly EventOfType<'background-shell-started'>[]

export const openShellsView: PluginViewFold<OpenShellsState> = {
  name: OPEN_SHELLS_VIEW,
  version: 1,
  initial: [],
  fold: (state, event) =>
    stepOpenLifecycles({ open: state, event: event as Event, kind: shellLifecycleKind }),
}

export const lostShellsIn = (state: OpenShellsState): ShellLifecycle[] => state.map(lostShellOf)
