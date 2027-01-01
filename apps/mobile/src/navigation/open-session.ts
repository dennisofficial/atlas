type TSessionRequestListener = (sessionId: string) => void

const listeners = new Set<TSessionRequestListener>()

export const subscribeSessionRequests = (listener: TSessionRequestListener): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const openSession = (sessionId: string): void => {
  for (const listener of listeners) listener(sessionId)
}
