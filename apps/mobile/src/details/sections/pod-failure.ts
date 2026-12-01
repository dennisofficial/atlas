import { detailsOf } from '@dltech/atlas-api-router'
import { POD_TURN_RUNNING } from '@dltech/atlas-session-details'

export const SIGN_IN_REQUIRED = 'Sign in to manage the pod.'

export const isPodTurnRunning = (failure: unknown): boolean =>
  detailsOf(failure)?.code === POD_TURN_RUNNING

export const podFailureMessageOf = (failure: unknown): string | undefined =>
  failure instanceof Error && failure.message !== '' ? failure.message : undefined
