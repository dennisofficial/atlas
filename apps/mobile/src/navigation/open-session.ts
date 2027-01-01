type TSessionRequestListener = (sessionId: string) => void

const listeners = new Set<TSessionRequestListener>()

let waiting: string | undefined

export const openSession = (sessionId: string): void => {
  for (const listener of listeners) listener(sessionId)
}

export const openSessionWhenReady = (sessionId: string): void => {
  if (listeners.size === 0) waiting = sessionId
  else openSession(sessionId)
}

export const subscribeSessionRequests = (listener: TSessionRequestListener): (() => void) => {
  listeners.add(listener)
  const held = waiting
  waiting = undefined
  if (held !== undefined) setTimeout(() => openSessionWhenReady(held), 0)
  return () => void listeners.delete(listener)
}
