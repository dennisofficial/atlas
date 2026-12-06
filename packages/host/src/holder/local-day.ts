const padded = (args: { value: number; width: number }): string =>
  `${args.value}`.padStart(args.width, '0')

const parsed = (instant: string): Date | null => {
  const at = new Date(instant)
  return Number.isNaN(at.getTime()) ? null : at
}

export function localDayOf(instant: string): string {
  const at = parsed(instant)
  if (at === null) return ''

  const year = padded({ value: at.getFullYear(), width: 4 })
  const month = padded({ value: at.getMonth() + 1, width: 2 })
  return `${year}-${month}-${padded({ value: at.getDate(), width: 2 })}`
}

export function localWeekdayOf(instant: string): string {
  const at = parsed(instant)
  if (at === null) return ''

  return at.toLocaleDateString('en-US', { weekday: 'long' })
}

export function todayLineOf(instant: string): string {
  const day = localDayOf(instant)
  if (day === '') return ''

  const weekday = localWeekdayOf(instant)
  return `Today is ${weekday === '' ? day : `${weekday}, ${day}`}.`
}
