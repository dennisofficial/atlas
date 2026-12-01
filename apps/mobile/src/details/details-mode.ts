import type { SyncKv } from '../storage/sync-kv'

export enum EDetailsNavigation {
  InCard = 'in-card',
  Native = 'native',
}

export const DETAILS_NAVIGATION_OPTIONS: readonly { value: EDetailsNavigation; label: string }[] = [
  { value: EDetailsNavigation.InCard, label: 'In card' },
  { value: EDetailsNavigation.Native, label: 'Native screens' },
]

export const DETAILS_NAVIGATION_DETAIL =
  'In card opens files, service logs, shell output and pod size as pages inside the details card. Native screens push files, logs and output over the session with the system back button and swipe-back, and open pod size in a system menu.'

export const DETAILS_NAVIGATION_KEY = 'details-navigation'

export const detailsNavigationOf = (raw: string | null): EDetailsNavigation =>
  DETAILS_NAVIGATION_OPTIONS.find((option) => option.value === raw)?.value ??
  EDetailsNavigation.InCard

type Listener = () => void

export type DetailsModeStore = {
  get: () => EDetailsNavigation
  set: (mode: EDetailsNavigation) => void
  subscribe: (listener: Listener) => () => void
}

export const createDetailsModeStore = ({ kv }: { kv: SyncKv }): DetailsModeStore => {
  const listeners = new Set<Listener>()
  return {
    get: () => detailsNavigationOf(kv.get(DETAILS_NAVIGATION_KEY)),
    set: (mode) => {
      if (kv.get(DETAILS_NAVIGATION_KEY) === mode) return
      kv.set({ key: DETAILS_NAVIGATION_KEY, value: mode })
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
