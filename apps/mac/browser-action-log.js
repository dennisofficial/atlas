import { eventLogOf } from './browser-cdp-events.js'
import { consoleLineOf, requestLineOf } from './browser-action-observe.js'

export const LOG_CAP = 6000

const fittedOf = ({ title, lines }) => {
  let start = 0
  let used = title.length + 1
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (used + lines[index].length + 1 > LOG_CAP) break
    used += lines[index].length + 1
    start = index
  }
  const dropped = start
  const kept = lines.slice(start)
  const parts = [title]
  if (dropped > 0) parts.push(`(${dropped} earlier entries left out)`)
  return parts.concat(kept).join('\n')
}

const failedFirst = (entries) => {
  const failed = entries.filter((entry) => entry.failure !== '' || entry.status >= 400)
  const rest = entries.filter((entry) => entry.failure === '' && entry.status < 400)
  return [...failed, ...rest]
}

export const consoleAction = ({ webContents, input }) => {
  const log = eventLogOf({ webContents })
  const entries = log.consoleSince(0)
  const clear = input?.clear === true
  if (clear) log.clearConsole()
  const note = clear ? '\n(Console cleared.)' : ''
  if (entries.length === 0) return { message: `No console messages for this tab yet.${note}` }
  const text = fittedOf({
    title: `Console (${entries.length}):`,
    lines: entries.map(consoleLineOf),
  })
  return { message: `${text}${note}` }
}

export const networkAction = ({ webContents, input }) => {
  const log = eventLogOf({ webContents })
  const filter = typeof input?.text === 'string' ? input.text : ''
  const entries = log.networkSince(0).filter((entry) => filter === '' || entry.url.includes(filter))
  if (entries.length === 0) {
    return {
      message:
        filter === ''
          ? 'No requests recorded for this tab yet.'
          : `No recorded request URL contains "${filter}".`,
    }
  }
  const text = fittedOf({
    title: `Network (${entries.length}):`,
    lines: failedFirst(entries).map(requestLineOf),
  })
  return { message: text }
}
