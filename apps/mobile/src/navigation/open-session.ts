type TSessionRequestListener = (sessionId: string) => void

const listeners = new Set<TSessionRequestListener>()

let waiting: string | undefined

export const openSession = (sessionId: string): void => {
  waiting = undefined
  for (const listener of listeners) listener(sessionId)
}

const deliverWaiting = (): void => {
  if (waiting === undefined || listeners.size === 0) return
  openSession(waiting)
}

const deliverSoon = (): void => void setTimeout(deliverWaiting, 0)

export const openSessionWhenReady = (sessionId: string): void => {
  waiting = sessionId
  deliverSoon()
}

export const subscribeSessionRequests = (listener: TSessionRequestListener): (() => void) => {
  listeners.add(listener)
  deliverSoon()
  return () => void listeners.delete(listener)
}
