export const TEAMMATE_RELAY_OWED_KIND = 'teammate-relay-owed'

export const TEAMMATE_RELAY_PAID_KIND = 'teammate-relay-paid'

export const teammateRelayOwedKeyOf = (turnId: string): string =>
  `${TEAMMATE_RELAY_OWED_KIND}:${turnId}`

export const teammateRelayPaidKeyOf = (turnId: string): string =>
  `${TEAMMATE_RELAY_PAID_KIND}:${turnId}`
