import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
let version = 0

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const routinesVersion = (): number => version

export const subscribeRoutinesVersion = subscribe

export const notifyRoutinesChanged = (): void => {
  version += 1
  for (const listener of listeners) listener()
}

export const useRoutinesVersion = (): number =>
  useSyncExternalStore(subscribe, routinesVersion, routinesVersion)
