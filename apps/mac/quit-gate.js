export const QUIT_REQUEST = 'atlas-desktop:quit-request'

export function createQuitGate({
  app,
  currentWindow = () => undefined,
  reveal = () => undefined,
  cleanup = () => undefined,
}) {
  let pending
  let nextRequestId = 1
  let quitting = false
  let cleaned = false

  const alive = (win) => win !== undefined && win !== null && win.isDestroyed?.() !== true

  const deliver = ({ win, requestId }) => {
    if (!alive(win)) return false
    win.webContents?.send?.(QUIT_REQUEST, { requestId })
    return true
  }

  const request = () => {
    if (pending !== undefined && !alive(pending.win)) pending = undefined
    if (pending === undefined) {
      const win = currentWindow()
      if (!alive(win)) return false
      pending = { requestId: nextRequestId, win }
      nextRequestId += 1
    }
    reveal(pending.win)
    deliver({ win: pending.win, requestId: pending.requestId })
    return true
  }

  const replay = (win) => {
    if (pending === undefined || pending.win !== win) return false
    return deliver({ win, requestId: pending.requestId })
  }

  const answer = ({ requestId, approved, sender, win }) => {
    if (pending === undefined) return false
    if (requestId !== pending.requestId) return false
    if (win !== pending.win) return false
    if (pending.win.webContents !== sender) return false
    pending = undefined
    if (approved !== true) return false
    quitting = true
    app?.quit?.()
    return true
  }

  const cleanupOnce = () => {
    if (cleaned) return
    cleaned = true
    cleanup()
  }

  return {
    request,
    replay,
    answer,
    beforeQuit: (event) => {
      if (quitting) {
        cleanupOnce()
        return true
      }
      event?.preventDefault?.()
      request()
      return false
    },
    allowQuit: () => {
      quitting = true
    },
    allowsClose: () => quitting,
    closeWindow: ({ event, win }) => {
      if (quitting) return true
      event?.preventDefault?.()
      win?.hide?.()
      return false
    },
    isPending: () => pending !== undefined,
    pendingRequestId: () => pending?.requestId,
  }
}
