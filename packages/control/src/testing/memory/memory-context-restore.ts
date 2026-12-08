import type { State } from './memory-state'

export const markContextRestorePendingIn = (params: {
  state: State
  sessionId: string
  at: string
}): boolean => {
  if (!params.state.sessions.has(params.sessionId)) return false
  params.state.contextRestorePending.set(params.sessionId, new Date(params.at).toISOString())
  return true
}

export const readContextRestorePendingIn = (params: {
  state: State
  sessionId: string
}): string | undefined => params.state.contextRestorePending.get(params.sessionId)

export const consumeContextRestorePendingIn = (params: {
  state: State
  sessionId: string
  pendingAt: string
}): boolean => {
  if (params.state.contextRestorePending.get(params.sessionId) !== params.pendingAt) return false
  params.state.contextRestorePending.delete(params.sessionId)
  return true
}
