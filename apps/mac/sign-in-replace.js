import { unlessAborted } from './sign-in-abort.js'
import { trackCookieChanges } from './sign-in-changes.js'
import {
  ATTEMPTS,
  byKeyOf,
  cookiesInSites,
  isKept,
  pauseToSettle,
  unexpiredAt,
} from './sign-in-match.js'
import { COOKIES_LEFT, ROLLBACK_MS, rollBack } from './sign-in-rollback.js'

const EXPIRY_MARGIN_MS = 60_000

class UnstableCookies extends Error {}

const makeExact = async ({ jar, sites, wanted, now, signal, changes }) => {
  const byKey = byKeyOf(wanted)
  const read = async () =>
    byKeyOf(await unlessAborted({ signal, work: () => cookiesInSites({ jar, sites }) }))
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const seen = await read()
    for (const [key, cookie] of seen) {
      if (!byKey.has(key)) await changes.remove({ cookie, signal })
    }
    if (byKey.size > 0) await changes.set({ cookies: [...byKey.values()], held: seen, signal })
    const held = await read()
    const missing = [...byKey].some(
      ([key, cookie]) => !isKept({ held: held.get(key), wanted: cookie, now: now() }),
    )
    const stray = [...held.keys()].some((key) => !byKey.has(key))
    if (!missing && !stray) return
    if (attempt < ATTEMPTS) await unlessAborted({ signal, work: pauseToSettle })
  }
  throw new UnstableCookies()
}

export async function replaceSignIns({
  jar,
  sites,
  cookies,
  now,
  signal,
  rollbackMs = ROLLBACK_MS,
}) {
  const wanted = cookies.filter(unexpiredAt(now() + EXPIRY_MARGIN_MS))
  const changes = trackCookieChanges({ jar })
  try {
    await makeExact({ jar, sites, wanted, now, signal, changes })
    signal.throwIfAborted()
    return { ok: true }
  } catch (error) {
    const left =
      changes.records().length === 0
        ? COOKIES_LEFT.Untouched
        : await rollBack({ jar, sites, changes, now, rollbackMs })
    return { ok: false, unstable: error instanceof UnstableCookies, left }
  }
}
