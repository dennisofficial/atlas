import { sessionIdOfPane } from './pane-command.js'

export const OPERATOR_ACTIVITY_PATH = '/desktop/mac-link/activity'

export const AWAY_GAP_MS = 10_000

export const COMMAND_INPUT_WINDOW_MS = 5_000

export const FOCUS_IDLE_SECONDS = 5

const POST_TIMEOUT_MS = 2_000

const CLAIMING_COMMANDS = new Set([
  'back',
  'forward',
  'reload',
  'reloadIgnoringCache',
  'stop',
  'focus',
  'find',
  'zoom',
])

export function createOperatorActivity({ secret, powerMonitor, fetchFn = fetch, now = Date.now }) {
  let origin
  let lastInputAt
  let lastUsedAt
  let reportedSession

  const post = (body) => {
    if (origin === undefined) return
    fetchFn(`${origin}${OPERATOR_ACTIVITY_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `atlas_desktop=${secret}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(POST_TIMEOUT_MS),
    }).catch(() => undefined)
  }

  const used = (sessionId) => {
    if (origin === undefined) return
    const at = now()
    const returned = lastUsedAt === undefined || at - lastUsedAt > AWAY_GAP_MS
    lastUsedAt = at
    const moved = sessionId !== undefined && sessionId !== reportedSession
    if (!returned && !moved) return
    reportedSession = sessionId
    post(sessionId === undefined ? {} : { sessionId })
  }

  const input = ({ paneId } = {}) => {
    lastInputAt = now()
    used(sessionIdOfPane(paneId))
  }

  const focused = () => {
    if (powerMonitor.getSystemIdleTime() <= FOCUS_IDLE_SECONDS) used()
  }

  const blurred = () => {
    lastUsedAt = undefined
    reportedSession = undefined
  }

  const command = ({ kind, id, byOperator }) => {
    if (byOperator !== true || !CLAIMING_COMMANDS.has(kind)) return
    if (lastInputAt === undefined || now() - lastInputAt > COMMAND_INPUT_WINDOW_MS) return
    used(sessionIdOfPane(id))
  }

  return {
    attach: (url) => {
      origin = new URL(url).origin
    },
    watch: (win) => {
      win.on('focus', focused)
      win.on('blur', blurred)
    },
    input,
    focused,
    blurred,
    command,
  }
}
