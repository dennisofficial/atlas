import { SPEECH_NEEDS_GATEWAY_KEY_CODE } from '@dltech/atlas-wire/web'

export enum ESpeechFailure {
  NeedsGatewayKey = 'needs-gateway-key',
  Unavailable = 'unavailable',
}

const codeOf = (value: unknown): unknown => {
  if (typeof value !== 'object' || value === null) return undefined
  const direct = Reflect.get(value, 'code')
  if (direct !== undefined) return direct
  const data = Reflect.get(value, 'data')
  if (typeof data !== 'object' || data === null) return undefined
  const dataCode = Reflect.get(data, 'code')
  if (dataCode !== undefined) return dataCode
  const details = Reflect.get(data, 'details')
  if (typeof details !== 'object' || details === null) return undefined
  return Reflect.get(details, 'code')
}

export function isNeedsGatewayKeyError(error: unknown): boolean {
  if (codeOf(error) === SPEECH_NEEDS_GATEWAY_KEY_CODE) return true
  if (typeof error !== 'object' || error === null) return false
  const cause = Reflect.get(error, 'cause')
  return cause !== undefined && cause !== error && isNeedsGatewayKeyError(cause)
}
