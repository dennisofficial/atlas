import { downloadsOf } from './browser-downloads.js'
import { EEventKind, eventLogOf } from './browser-cdp-events.js'
import { oneLine } from './browser-line.js'

export const OBSERVE_LINES = 10

const LINE_CAP = 240

const isErrorOf = (entry) =>
  entry.kind === EEventKind.Exception || entry.level === 'error' || entry.level === 'assert'

const isFailedOf = (entry) => entry.failure !== '' || entry.status >= 400

const cappedOf = (text) => {
  const line = String(text).replace(/\s+/g, ' ').trim()
  return line.length > LINE_CAP ? `${line.slice(0, LINE_CAP)}…` : line
}

const whereOf = (entry) =>
  entry.url === '' ? '' : ` (${oneLine(entry.url)}${entry.line > 0 ? `:${entry.line + 1}` : ''})`

export const consoleLineOf = (entry) =>
  `- [${entry.level}] ${cappedOf(entry.text)}${whereOf(entry)}`

export const requestLineOf = (entry) => {
  const status = entry.failure !== '' ? entry.failure : String(entry.status)
  const type = entry.type === '' ? '' : ` ${entry.type}`
  return `- ${entry.method} ${status}${type} ${cappedOf(entry.url)}`
}

const sizeOf = (bytes) => {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  if (value < 1024) return `${Math.round(value)} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

const downloadLinesOf = ({ observe, now }) => {
  const known = observe.downloads instanceof Map ? observe.downloads : new Map()
  const lines = []
  for (const entry of now) {
    const previous = known.get(entry.id)
    if (previous === undefined) {
      lines.push(
        entry.state === 'completed'
          ? `Downloaded ${cappedOf(entry.name)} (${sizeOf(entry.total || entry.received)})`
          : `Download started: ${cappedOf(entry.name)}`,
      )
      continue
    }
    if (previous === 'progressing' && entry.state === 'completed')
      lines.push(`Downloaded ${cappedOf(entry.name)} (${sizeOf(entry.total || entry.received)})`)
  }
  return lines
}

const downloadsMarkOf = (webContents) => {
  const marks = new Map()
  for (const entry of downloadsOf(webContents?.session)) marks.set(entry.id, entry.state)
  return marks
}

export const observeStartOf = ({ webContents }) => {
  const log = eventLogOf({ webContents })
  return { mark: log.mark(), downloads: downloadsMarkOf(webContents) }
}

const listOf = ({ title, lines }) => {
  const kept = lines.slice(0, OBSERVE_LINES)
  const rest = lines.length - kept.length
  return [title, ...kept, ...(rest > 0 ? [`(${rest} more)`] : [])].join('\n')
}

export const observeReportOf = ({ webContents, observe, dialogLines = [] }) => {
  const lines = []
  if (observe !== undefined) {
    const log = eventLogOf({ webContents })
    const errors = log.consoleSince(observe.mark).filter(isErrorOf)
    if (errors.length > 0)
      lines.push(listOf({ title: 'Console errors:', lines: errors.map(consoleLineOf) }))
    const failed = log.networkSince(observe.mark).filter(isFailedOf)
    if (failed.length > 0)
      lines.push(listOf({ title: 'Failed requests:', lines: failed.map(requestLineOf) }))
    const downloads = downloadLinesOf({
      observe,
      now: downloadsOf(webContents?.session),
    })
    if (downloads.length > 0)
      lines.push(listOf({ title: 'Downloads:', lines: downloads.map((line) => `- ${line}`) }))
  }
  for (const line of dialogLines) lines.push(cappedOf(line))
  return lines
}
