import { REAUTH_REQUIRED_CODE } from '@dltech/atlas-wire/web'
import { ForbiddenException } from '@nestjs/common'
import type { IdentityConfirmations } from '../../_core/ports/identity-confirmation'
import type { VerifiedSession } from '../../_core/types/auth.types'

export const FRESH_SESSION_WINDOW_MS = 60 * 60 * 1000

export async function assertFreshSession(args: {
  auth: VerifiedSession
  confirmations: IdentityConfirmations
  now?: Date
}): Promise<void> {
  const confirmed = await args.confirmations.recentlyConfirmed({
    auth: args.auth,
    ...(args.now === undefined ? {} : { now: args.now }),
  })
  if (confirmed) return
  throw new ForbiddenException({
    statusCode: 403,
    message: REAUTH_REQUIRED_CODE,
    code: REAUTH_REQUIRED_CODE,
  })
}
