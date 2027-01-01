import { unlessAborted } from './sign-in-abort.js'
import {
  ATTEMPTS,
  byKeyOf,
  cookiesInSites,
  isKept,
  pauseToSettle,
  unexpiredAt,
} from './sign-in-match.js'

export const ROLLBACK_MS = 5000

export const COOKIES_LEFT = Object.freeze({
  Untouched: 'untouched',
  Restored: 'restored',
  RestoredAroundChanges: 'restored-around-changes',
  Mixed: 'mixed',
  Unknown: 'unknown',
})

const liveEarlierOf = ({ record: { earlier }, now }) =>
  earlier !== undefined && unexpiredAt(now)(earlier) ? earlier : undefined

const isOurs = ({ held, record: { earlier, written }, wroteValueOf, now }) => {
  if (written === undefined) return held.value !== earlier?.value && wroteValueOf(held)
  return (
    isKept({ held, wanted: written, now }) ||
    (held.value === written.value && written.value !== earlier?.value)
  )
}

const undoOf = ({ record, held, wroteValueOf, now }) => {
  const earlier = liveEarlierOf({ record, now })
  if (held === undefined) {
    return record.written === undefined && earlier !== undefined ? { set: earlier } : undefined
  }
  if (!isOurs({ held, record, wroteValueOf, now })) return undefined
  if (earlier === undefined) return { remove: held }
  return isKept({ held, wanted: earlier, now }) ? undefined : { set: earlier }
}

const verdictOf = ({ records, held, now }) => {
  const changedSince = records.some((record) => {
    const earlier = liveEarlierOf({ record, now })
    return earlier !== undefined && held.get(record.key)?.value !== earlier.value
  })
  return changedSince ? COOKIES_LEFT.RestoredAroundChanges : COOKIES_LEFT.Restored
}

const restore = async ({ jar, sites, changes, now, signal }) => {
  await changes.settled({ signal })
  for (let attempt = 1; ; attempt += 1) {
    const held = byKeyOf(
      await unlessAborted({ signal, work: () => cookiesInSites({ jar, sites }) }),
    )
    const records = changes.records()
    const { wroteValueOf } = changes
    const undos = records.flatMap(
      (record) => undoOf({ record, held: held.get(record.key), wroteValueOf, now: now() }) ?? [],
    )
    if (undos.length === 0) return verdictOf({ records, held, now: now() })
    if (attempt > ATTEMPTS) return COOKIES_LEFT.Mixed
    if (attempt > 1) await unlessAborted({ signal, work: pauseToSettle })
    for (const { remove } of undos) {
      if (remove !== undefined) await changes.remove({ cookie: remove, signal })
    }
    const cookies = undos.flatMap(({ set }) => set ?? [])
    if (cookies.length > 0) await changes.set({ cookies, held, signal })
  }
}

export async function rollBack({ jar, sites, changes, now, rollbackMs }) {
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), rollbackMs)
  try {
    return await restore({ jar, sites, changes, now, signal: deadline.signal })
  } catch {
    return changes.isPending() ? COOKIES_LEFT.Unknown : COOKIES_LEFT.Mixed
  } finally {
    clearTimeout(timer)
  }
}
