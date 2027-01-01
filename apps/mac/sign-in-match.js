import { hostInSites } from './sign-in-sites.js'

export const ATTEMPTS = 3

const SETTLE_MS = 100

const BROWSER_MAX_COOKIE_AGE_SECONDS = 400 * 24 * 60 * 60

const STORED_AS_SENT = [
  'value',
  'httpOnly',
  'secure',
  'sameSite',
  'priority',
  'sourceScheme',
  'sourcePort',
]

export const keyOf = ({ name, domain, path, partitionKey }) =>
  JSON.stringify([
    name,
    domain,
    path,
    partitionKey?.topLevelSite ?? null,
    partitionKey?.hasCrossSiteAncestor ?? null,
  ])

export const byKeyOf = (cookies) => new Map(cookies.map((cookie) => [keyOf(cookie), cookie]))

export const unexpiredAt =
  (time) =>
  ({ expires }) =>
    expires === undefined || expires * 1000 > time

const expiryKept = ({ held, wanted, now }) => {
  if (held === undefined || wanted === undefined) return held === wanted
  const cut = Math.min(wanted, now / 1000 + BROWSER_MAX_COOKIE_AGE_SECONDS)
  return held >= cut - 1 && held <= wanted + 1
}

export const isKept = ({ held, wanted, now }) =>
  held !== undefined &&
  STORED_AS_SENT.every((field) => held[field] === wanted[field]) &&
  expiryKept({ held: held.expires, wanted: wanted.expires, now })

export const cookiesInSites = async ({ jar, sites }) => {
  const cookies = await jar.list()
  return cookies.filter((cookie) => hostInSites({ host: cookie.domain, sites }))
}

export const pauseToSettle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
