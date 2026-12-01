import { localDayOf, localWeekdayOf } from './local-day'
import { VolatilePromptFragment } from './volatile'

export class TodayFragment extends VolatilePromptFragment {
  readonly id = 'environment.today'

  stamp(): string {
    return localDayOf(new Date().toISOString())
  }

  text(): string {
    const instant = new Date().toISOString()
    const day = localDayOf(instant)
    if (day === '') return ''

    const weekday = localWeekdayOf(instant)
    return `Today is ${weekday === '' ? day : `${weekday}, ${day}`}.`
  }
}
