import { parse } from 'tldts'

export const MAX_SIGN_IN_SITES = 10

const HOST_NAME =
  /^(?=.{1,253}$)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$/

export const hostInSites = ({ host, sites }) => {
  const bare = host.replace(/^\./, '').toLowerCase()
  return sites.some((site) => bare === site || bare.endsWith(`.${site}`))
}

const siteOf = (value) => {
  if (typeof value !== 'string') return undefined
  const site = value.trim().toLowerCase()
  if (!HOST_NAME.test(site)) return undefined
  const { isIp, domain } = parse(site, { allowPrivateDomains: true })
  return isIp || domain === null ? undefined : site
}

export const siteListOf = (values) => {
  if (!Array.isArray(values) || values.length === 0 || values.length > MAX_SIGN_IN_SITES) {
    return undefined
  }
  const sites = values.map(siteOf)
  return sites.includes(undefined) ? undefined : [...new Set(sites)]
}
