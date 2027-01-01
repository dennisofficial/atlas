import { useEffect, useSyncExternalStore } from 'react'

export const screenFocusFake = () => {
  const listeners = new Set<() => void>()
  let focused = true
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  return {
    setFocused: (next: boolean) => {
      focused = next
      for (const listener of listeners) listener()
    },
    useFocusEffect: (effect: () => (() => void) | undefined): void => {
      const isFocused = useSyncExternalStore(subscribe, () => focused)
      useEffect(() => (isFocused ? effect() : undefined), [effect, isFocused])
    },
  }
}
