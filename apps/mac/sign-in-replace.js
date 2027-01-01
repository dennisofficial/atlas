import { unlessAborted } from './sign-in-abort.js'
import { hostInSites } from './sign-in-sites.js'

export const ROLLBACK_MS = 5000

export const COOKIES_LEFT = Object.freeze({
  Untouched: 'untouched',
  Restored: 'restored',
  Mixed: 'mixed',
})

const ATTEMPTS = 3

const SETTLE_MS = 100

const EXPIRY_MARGIN_MS = 60_000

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

class UnstableCookies extends Error {}

const keyOf = ({ name, domain, path, partitionKey }) =>
  JSON.stringify([
    name,
    domain,
    path,
    partitionKey?.topLevelSite ?? null,
    partitionKey?.hasCrossSiteAncestor ?? null,
  ])

const byKeyOf = (cookies) => new Map(cookies.map((cookie) => [keyOf(cookie), cookie]))

const unexpiredAt =
  (time) =>
  ({ expires }) =>
    expires === undefined || expires * 1000 > time

const expiryKept = ({ held, wanted, now }) => {
  if (held === undefined || wanted === undefined) return held === wanted
  const cut = Math.min(wanted, now / 1000 + BROWSER_MAX_COOKIE_AGE_SECONDS)
  return held >= cut - 1 && held <= wanted + 1
}

const isKept = ({ held, wanted, now }) =>
  held !== undefined &&
  STORED_AS_SENT.every((field) => held[field] === wanted[field]) &&
  expiryKept({ held: held.expires, wanted: wanted.expires, now })

export const cookiesInSites = async ({ jar, sites }) => {
  const cookies = await jar.list()
  return cookies.filter((cookie) => hostInSites({ host: cookie.domain, sites }))
}

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS))

const makeExact = async ({ jar, sites, wanted, now, signal, isStray, onChange }) => {
  const byKey = byKeyOf(wanted)
  const read = () => unlessAborted({ signal, work: () => cookiesInSites({ jar, sites }) })
  const change = (work) =>
    unlessAborted({
      signal,
      work: () => {
        onChange()
        return work()
      },
    })
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    for (const cookie of await read()) {
      if (!byKey.has(keyOf(cookie))) await change(() => jar.remove(cookie))
    }
    if (byKey.size > 0) await change(() => jar.set([...byKey.values()]))
    const held = byKeyOf(await read())
    const missing = [...byKey].some(
      ([key, cookie]) => !isKept({ held: held.get(key), wanted: cookie, now }),
    )
    const stray = [...held.keys()].some((key) => !byKey.has(key) && isStray(key))
    if (!missing && !stray) return
    if (attempt < ATTEMPTS) await unlessAborted({ signal, work: settle })
  }
  throw new UnstableCookies()
}

const restore = async ({ jar, sites, before, applied, now, rollbackMs }) => {
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), rollbackMs)
  const ours = byKeyOf(applied)
  try {
    await makeExact({
      jar,
      sites,
      wanted: before,
      now,
      signal: deadline.signal,
      isStray: (key) => ours.has(key),
      onChange: () => undefined,
    })
    return COOKIES_LEFT.Restored
  } catch {
    return COOKIES_LEFT.Mixed
  } finally {
    clearTimeout(timer)
  }
}

export async function replaceSignIns({
  jar,
  sites,
  cookies,
  now,
  signal,
  rollbackMs = ROLLBACK_MS,
}) {
  const live = unexpiredAt(now + EXPIRY_MARGIN_MS)
  const wanted = cookies.filter(live)
  let before = []
  let changed = false
  try {
    before = await unlessAborted({ signal, work: () => cookiesInSites({ jar, sites }) })
    await makeExact({
      jar,
      sites,
      wanted,
      now,
      signal,
      isStray: () => true,
      onChange: () => {
        changed = true
      },
    })
    signal.throwIfAborted()
    return { ok: true }
  } catch (error) {
    const unstable = error instanceof UnstableCookies
    const left = changed
      ? await restore({
          jar,
          sites,
          before: before.filter(live),
          applied: wanted,
          now,
          rollbackMs,
        })
      : COOKIES_LEFT.Untouched
    return { ok: false, unstable, left }
  }
}
