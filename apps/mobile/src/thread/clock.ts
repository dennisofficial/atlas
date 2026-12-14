import { useCallback, useSyncExternalStore } from 'react'

const TICK_MS = 1_000

let current = Date.now()
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

const tick = () => {
  current = Date.now()
  for (const listener of listeners) listener()
}

const subscribeClock = (listener: () => void): (() => void) => {
  listeners.add(listener)
  if (timer === undefined) {
    current = Date.now()
    timer = setInterval(tick, TICK_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0 || timer === undefined) return
    clearInterval(timer)
    timer = undefined
  }
}

const idleOf = (): void => undefined

const subscribeNothing = (_listener: () => void): (() => void) => idleOf

const nowOf = (): number => current

export const useClockNow = (active: boolean): number => {
  const subscribe = useCallback(active ? subscribeClock : subscribeNothing, [active])
  return useSyncExternalStore(subscribe, nowOf, nowOf)
}
