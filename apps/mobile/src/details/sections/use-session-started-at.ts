import { useSessionRows } from '../../thread/session/use-session-rows'
import { startedAtOf } from './usage-model'

export const useSessionStartedAt = (sessionId: string): string | undefined =>
  startedAtOf({ rows: useSessionRows(), sessionId })
