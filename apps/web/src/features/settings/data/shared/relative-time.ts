export { relativeTimeOf } from '@dltech/atlas-client/settings'

const DAY_MS = 86_400_000
const UNKNOWN = '—'

export function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return UNKNOWN
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function daysUntil({ iso, now }: { iso: string; now: number }): number {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 0
  return Math.max(0, Math.ceil((then - now) / DAY_MS))
}
