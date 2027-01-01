import { clockAt } from './routine-format'

const DAY_MS = 86_400_000
const DAYS_PER_WEEK = 7

export const timezoneCityOf = (zone: string): string =>
  zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone

const dayNumberOf = (args: { at: number; timeZone: string }): number => {
  const day = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: args.timeZone,
  }).format(args.at)
  return Math.round(Date.parse(`${day}T00:00:00.000Z`) / DAY_MS)
}

export const dayWordOf = (args: { iso: string; now: number; timeZone: string }): string => {
  const { now, timeZone } = args
  const at = Date.parse(args.iso)
  const apart = dayNumberOf({ at, timeZone }) - dayNumberOf({ at: now, timeZone })
  if (apart === 0) return 'Today'
  if (apart === 1) return 'Tomorrow'
  if (apart === -1) return 'Yesterday'
  const near = Math.abs(apart) < DAYS_PER_WEEK
  return new Date(at).toLocaleDateString('en-GB', {
    timeZone,
    ...(near ? { weekday: 'long' } : { day: 'numeric', month: 'short' }),
  })
}

export const timeWordsOf = (args: { iso: string; now: number; timeZone: string }): string =>
  `${dayWordOf(args)} at ${clockAt(args)}`

export const dayTimeOf = (args: { iso: string; now: number; timeZone: string }): string =>
  `${dayWordOf(args)} · ${clockAt(args)}`
