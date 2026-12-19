import type { SharedV4ProviderMetadata } from '@ai-sdk/provider'

const numberOf = (value: unknown): number | undefined => {
  const parsed =
    typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

/** The dollars the AI Gateway reports: the charged `cost`, else its `marketCost`. */
export const gatewayCostOf = (
  metadata: SharedV4ProviderMetadata | undefined,
): number | undefined => {
  const gateway = metadata?.gateway
  return numberOf(gateway?.cost) ?? numberOf(gateway?.marketCost)
}
