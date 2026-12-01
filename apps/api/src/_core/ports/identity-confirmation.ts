import type { VerifiedSession } from '../types/auth.types'

export const IDENTITY_CONFIRMATIONS = Symbol('IDENTITY_CONFIRMATIONS')

export const IDENTITY_CONFIRMATION_EMAIL = Symbol('IDENTITY_CONFIRMATION_EMAIL')

export interface IdentityConfirmations {
  recentlyConfirmed(args: { auth: VerifiedSession; now?: Date }): Promise<boolean>
}
