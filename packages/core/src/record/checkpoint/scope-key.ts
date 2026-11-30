import { sha256Hex } from '../../events/event-identity'

const CALL_KEY_PATTERN = /^[A-Za-z0-9_.:-]+$/

export const callScopeKeyOf = (callId: string): string => {
  if (CALL_KEY_PATTERN.test(callId) && callId.replace(/\./g, '') !== '') return callId
  return `h${sha256Hex(new TextEncoder().encode(callId)).slice(0, 16)}`
}
