import { getDomain, parse } from 'tldts'

export const brandDomainOf = (host: string): string | undefined =>
  getDomain(host, { allowPrivateDomains: true }) ?? undefined

export const isRegistrableHost = (host: string): boolean => {
  const parsed = parse(host, { allowPrivateDomains: true })
  return parsed.domain !== null && (parsed.isIcann === true || parsed.isPrivate === true)
}
