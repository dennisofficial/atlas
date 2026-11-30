import { getDomain } from 'tldts'

export const brandDomainOf = (host: string): string | undefined =>
  getDomain(host, { allowPrivateDomains: true }) ?? undefined
