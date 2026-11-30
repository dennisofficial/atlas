import { EPodOrigin } from '@dltech/atlas-core'
import { EPodStart } from '@dltech/atlas-pods/sandbox/sandbox-provider'

export const podOriginOf = (start: EPodStart | undefined): EPodOrigin => {
  if (start === undefined) return EPodOrigin.Unknown
  return start === EPodStart.Created ? EPodOrigin.Created : EPodOrigin.Resumed
}
