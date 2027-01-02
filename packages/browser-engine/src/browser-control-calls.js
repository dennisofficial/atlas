const ANSWERED_LIMIT = 256

const failureOf = (message) => ({ ok: false, message })

export const outboundOf = ({ observeLines: _inMessage, ...answer }) => answer

export const createAnsweredCalls = () => {
  const answered = new Set()
  const remember = (callId) => {
    answered.add(callId)
    if (answered.size <= ANSWERED_LIMIT) return
    answered.delete(answered.values().next().value)
  }
  return { has: (callId) => answered.has(callId), remember }
}

export const resultOf = (call, outcome, { tabId, host }) => {
  if (call.signal.aborted) {
    return failureOf(call.reason ?? 'The browser action was cancelled')
  }
  const readable = typeof outcome === 'object' && outcome !== null
  const failed = !readable || outcome.ok !== true
  const message = readable && typeof outcome.message === 'string' ? outcome.message : ''
  if (failed && call.popups.length === 0) {
    return failureOf(message === '' ? 'The browser action failed' : message)
  }
  return {
    ok: true,
    message: failed ? '' : message,
    tabId,
    host,
    ...(readable && Array.isArray(outcome.observeLines) && outcome.observeLines.length > 0
      ? { observeLines: outcome.observeLines }
      : {}),
    ...(readable && typeof outcome.jpeg === 'string' && outcome.jpeg !== ''
      ? { jpeg: outcome.jpeg }
      : {}),
  }
}
