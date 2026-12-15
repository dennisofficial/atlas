import { ESummaryState } from './use-resolved-session-summary'

export const RESOLVING_NOTICE = 'Looking for this session.'
export const MISSING_NOTICE = 'This session could not be found.'
export const MISSING_HINT = 'Nothing is started and nothing is sent until it is found.'

export const unresolvedNoticeOf = (state: ESummaryState): string =>
  state === ESummaryState.Resolving ? RESOLVING_NOTICE : MISSING_NOTICE
