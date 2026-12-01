import type { PresenceState } from '@dltech/atlas-notifications/client'

import { DETAILS_ROUTE_SEGMENTS } from '../../details/details-destination'

const SESSION_PATH = new RegExp(`/sessions/([^/]+)(?:/(?:${DETAILS_ROUTE_SEGMENTS.join('|')}))?/?$`)

const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export const sessionIdOfPathname = (pathname: string): string | null => {
  const segment = SESSION_PATH.exec(pathname)?.[1]
  return segment === undefined ? null : decodeSegment(segment)
}

export const presenceStateOf = (args: {
  sessionId: string | null
  appState: string | null | undefined
}): PresenceState => ({
  sessionId: args.sessionId,
  foreground: args.appState === 'active',
})
