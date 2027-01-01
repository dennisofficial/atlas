import { hostInSites } from './sign-in-sites.js'

const keyOf = ({ name, domain, path, partitionKey }) =>
  JSON.stringify([
    name,
    domain,
    path,
    partitionKey?.topLevelSite ?? null,
    partitionKey?.hasCrossSiteAncestor ?? null,
  ])

const unexpiredAt =
  (now) =>
  ({ expires }) =>
    expires === undefined || expires * 1000 > now

export const cookiesInSites = async ({ jar, sites }) => {
  const cookies = await jar.list()
  return cookies.filter((cookie) => hostInSites({ host: cookie.domain, sites }))
}

const makeExact = async ({ jar, sites, wanted }) => {
  const byKey = new Map(wanted.map((cookie) => [keyOf(cookie), cookie]))
  for (const cookie of await cookiesInSites({ jar, sites })) {
    if (!byKey.has(keyOf(cookie))) await jar.remove(cookie)
  }
  if (byKey.size > 0) await jar.set([...byKey.values()])
  const held = new Map(
    (await cookiesInSites({ jar, sites })).map((cookie) => [keyOf(cookie), cookie.value]),
  )
  for (const [key, cookie] of byKey) {
    if (held.get(key) !== cookie.value) throw new Error('A cookie was not stored')
  }
}

export async function replaceSignIns({ jar, sites, cookies, now }) {
  const before = await cookiesInSites({ jar, sites })
  const unexpired = unexpiredAt(now)
  try {
    await makeExact({ jar, sites, wanted: cookies.filter(unexpired) })
    return { ok: true }
  } catch {
    try {
      await makeExact({ jar, sites, wanted: before.filter(unexpired) })
      return { ok: false, restored: true }
    } catch {
      return { ok: false, restored: false }
    }
  }
}
