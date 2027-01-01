export const CONSENT_TIMEOUT_MS = 45_000

export const CONSENT = Object.freeze({
  Allowed: 'allowed',
  Refused: 'refused',
  Unanswered: 'unanswered',
  Hidden: 'hidden',
  Cancelled: 'cancelled',
})

const onScreen = (win) =>
  win !== undefined && !win.isDestroyed() && win.isVisible() && !win.isMinimized()

const abortOf = (signal) =>
  new Promise((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))

export async function askSignInConsent({
  dialog,
  win,
  message,
  detail,
  signal,
  timeoutMs = CONSENT_TIMEOUT_MS,
}) {
  if (signal.aborted) return CONSENT.Cancelled
  if (!onScreen(win)) return CONSENT.Hidden
  const expiry = new AbortController()
  const timer = setTimeout(() => expiry.abort(), timeoutMs)
  const dismissed = AbortSignal.any([signal, expiry.signal])
  let answer
  try {
    answer = await Promise.race([
      dialog.showMessageBox(win, {
        type: 'warning',
        buttons: ["Don't Allow", 'Allow'],
        defaultId: 0,
        cancelId: 0,
        message,
        detail,
        signal: dismissed,
      }),
      abortOf(dismissed),
    ])
  } catch {
    answer = undefined
  } finally {
    clearTimeout(timer)
  }
  if (signal.aborted) return CONSENT.Cancelled
  if (expiry.signal.aborted) return CONSENT.Unanswered
  return answer?.response === 1 ? CONSENT.Allowed : CONSENT.Refused
}
