import { unlessAborted } from './sign-in-abort.js'
import { keyOf } from './sign-in-match.js'

export function trackCookieChanges({ jar }) {
  const records = new Map()
  let last = Promise.resolve()
  let pending = false

  const note = ({ key, earlier, written }) => {
    if (!records.has(key)) records.set(key, { key, earlier, written })
  }

  const wroteValueOf = ({ name, value }) =>
    [...records.values()].some(({ written }) => written?.name === name && written.value === value)

  const send = ({ signal, work }) =>
    unlessAborted({
      signal,
      work: () => {
        pending = true
        last = work().finally(() => {
          pending = false
        })
        return last
      },
    })

  return {
    records: () => [...records.values()],
    wroteValueOf,
    isPending: () => pending,
    settled: ({ signal }) => unlessAborted({ signal, work: () => last.catch(() => undefined) }),
    remove: ({ cookie, signal }) =>
      send({
        signal,
        work: () => {
          note({ key: keyOf(cookie), earlier: wroteValueOf(cookie) ? undefined : cookie })
          return jar.remove(cookie)
        },
      }),
    set: ({ cookies, held, signal }) =>
      send({
        signal,
        work: () => {
          for (const written of cookies) {
            const key = keyOf(written)
            note({ key, earlier: held.get(key), written })
          }
          return jar.set(cookies)
        },
      }),
  }
}
