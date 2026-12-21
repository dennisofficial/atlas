import { BrowserActionError } from './browser-action-page.js'
import { runInWorld } from './browser-action-world.js'
import { refTargetOf, staleRefMessage } from './browser-cdp-refs.js'
import { snapshotDataOf } from './browser-cdp-snapshot.js'
import { oneLine } from './browser-line.js'

export const SNAPSHOT_CAP = 6000

export const CHANGE_CAP = 2000

const TITLE_CAP = 150

const URL_CAP = 300

const EMPTY = '(no readable content)'

const NOTE_SUFFIX = ' more lines. Snapshot to read the rest.)'

const pageNoteOf = ({ dropped, next }) =>
  `(${dropped} more lines. Snapshot again with offset ${next} to read on, or snapshot a landmark ref.)`

const skippedNoteOf = (offset) => `(${offset} earlier lines skipped.)`

const EMITTED = new Set(['control', 'heading', 'landmark'])

const textOf = (value) => (typeof value === 'string' ? value : '')

const capOf = (text, limit) => (text.length > limit ? text.slice(0, limit) : text)

export const noteOf = (dropped) => `(${dropped}${NOTE_SUFFIX}`

export const itemsOf = (data) => {
  if (data === null || typeof data !== 'object' || !Array.isArray(data.items))
    throw new BrowserActionError('The page could not be read')
  return data.items.filter(
    (item) =>
      item !== null &&
      typeof item === 'object' &&
      typeof item.line === 'string' &&
      typeof item.kind === 'string' &&
      Number.isFinite(item.depth),
  )
}

const hasEmittedChild = (items, index) => {
  const base = items[index].depth
  for (let cursor = index + 1; cursor < items.length; cursor += 1) {
    if (items[cursor].depth <= base) return false
    if (EMITTED.has(items[cursor].kind)) return true
  }
  return false
}

export const visibleItemsOf = ({ items, full }) =>
  full
    ? items
    : items.filter(
        (item, index) =>
          EMITTED.has(item.kind) && (item.kind !== 'landmark' || hasEmittedChild(items, index)),
      )

export const indentedOf = (item) =>
  `${'  '.repeat(Math.max(0, Math.min(item.depth, 40)))}- ${item.line}`

const TEXT_PREFIX = 'text: '

const MERGED_TEXT_CAP = 300

const isTextLine = (item) => item.kind === 'text' && item.line.startsWith(TEXT_PREFIX)

export const mergedTextOf = (items) => {
  const merged = []
  for (const item of items) {
    const previous = merged.at(-1)
    if (
      previous !== undefined &&
      isTextLine(previous) &&
      isTextLine(item) &&
      previous.depth === item.depth &&
      previous.line.length + item.line.length - TEXT_PREFIX.length < MERGED_TEXT_CAP
    ) {
      merged[merged.length - 1] = {
        ...previous,
        line: `${previous.line} ${item.line.slice(TEXT_PREFIX.length)}`,
      }
      continue
    }
    merged.push(item)
  }
  return merged
}

const linesOf = ({ items, cap }) => {
  const lines = []
  let used = 0
  let dropped = 0
  let overflow = false
  for (const item of items) {
    const line = indentedOf(item)
    if (overflow || (lines.length > 0 && used + line.length + 1 > cap)) {
      overflow = true
      dropped += 1
      continue
    }
    lines.push(line)
    used += line.length + 1
  }
  return { text: lines.join('\n'), dropped }
}

const headerOf = (data) => {
  const parts = [
    `Page: ${capOf(oneLine(textOf(data.title)), TITLE_CAP)}`,
    `URL: ${capOf(oneLine(textOf(data.url)), URL_CAP)}`,
  ]
  const scrollMax = Number(data.scrollMax)
  if (Number.isFinite(scrollMax) && scrollMax > 0) {
    const scrollY = Number.isFinite(Number(data.scrollY)) ? Math.round(Number(data.scrollY)) : 0
    parts.push(`Scrolled ${scrollY} of ${Math.round(scrollMax)}`)
  }
  return parts
}

export const formatSnapshot = ({
  data,
  full = false,
  cap = SNAPSHOT_CAP,
  header = true,
  offset = 0,
}) => {
  const skipped = Math.max(0, Math.floor(Number(offset) || 0))
  const items = mergedTextOf(visibleItemsOf({ items: itemsOf(data), full })).slice(skipped)
  const headerLines = header ? headerOf(data) : []
  if (skipped > 0) headerLines.push(skippedNoteOf(skipped))
  const headerText = headerLines.join('\n')
  const headerLength = headerText === '' ? 0 : headerText.length + 1
  const room = Math.max(0, cap - headerLength)

  const fitOf = (budget) => {
    const body = linesOf({ items, cap: budget })
    const bodyText = body.text === '' ? EMPTY : body.text
    const note =
      body.dropped > 0
        ? pageNoteOf({ dropped: body.dropped, next: skipped + items.length - body.dropped })
        : ''
    return { bodyText, note, total: bodyText.length + (note === '' ? 0 : note.length + 1) }
  }

  let fit = fitOf(room)
  if (fit.total > room) {
    const reserve =
      pageNoteOf({ dropped: items.length, next: skipped + items.length }).length +
      1 +
      EMPTY.length +
      1
    fit = fitOf(Math.max(0, room - reserve))
  }
  const lines = [...headerLines, fit.bodyText]
  if (fit.note !== '') lines.push(fit.note)
  return lines.join('\n')
}

export const comparableOf = (data) => {
  const items = visibleItemsOf({ items: itemsOf(data), full: true })
  return {
    items,
    lines: items.map((item) => item.line),
    url: textOf(data.url),
    title: textOf(data.title),
  }
}

const differenceOf = ({ before, after }) => {
  const counts = new Map()
  for (const line of before) counts.set(line, (counts.get(line) ?? 0) + 1)
  const added = []
  for (const line of after) {
    const count = counts.get(line) ?? 0
    if (count > 0) counts.set(line, count - 1)
    else added.push(line)
  }
  let removed = 0
  for (const count of counts.values()) removed += count
  return { added, removed }
}

export const changeOf = ({ before, after }) => {
  const { added, removed } = differenceOf({ before, after })
  if (added.length === 0 && removed === 0)
    return { kind: 'same', text: 'Nothing on the page changed.' }
  const addedText = added.map((line) => `- ${line}`).join('\n')
  const changed = added.length + removed
  if (addedText.length > CHANGE_CAP || changed > Math.max(1, Math.round(after.length * 0.4)))
    return { kind: 'fallback', text: 'The page changed:' }
  const parts = []
  if (added.length > 0) parts.push('New on the page:', addedText)
  if (removed > 0) parts.push(`${removed} line${removed === 1 ? '' : 's'} left the page.`)
  return { kind: 'changed', text: parts.join('\n') }
}

export const snapshotOf = async ({ webContents, input, signal }) => {
  if (signal?.aborted === true) throw new BrowserActionError('Cancelled')
  const raw = input?.ref
  const scope = typeof raw === 'string' ? raw.replace(/^@/, '') : null
  const scoped =
    scope === null
      ? undefined
      : await refTargetOf({ webContents, ref: scope }).then((target) => ({
          frameId: target.record.frameId,
          backendNodeId: target.record.backendNodeId,
        }))
  const data = await snapshotDataOf({ webContents, scoped })
  if (data !== null && typeof data === 'object' && data.missing === true)
    throw new BrowserActionError(staleRefMessage(scope))
  if (scoped === undefined) await rememberSnapshot({ webContents, data, signal })
  return { message: formatSnapshot({ data, full: input?.full === true, offset: input?.offset }) }
}

export function atlasStamp() {
  if (globalThis.atlasStampState === undefined) {
    const state = { mutations: 0 }
    new MutationObserver((records) => {
      state.mutations += records.length
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    globalThis.atlasStampState = state
  }
  return {
    url: String(location.href),
    mutations: globalThis.atlasStampState.mutations,
    nodes: document.querySelectorAll('*').length,
  }
}

const stamps = new WeakMap()

const stampOf = async ({ webContents, signal }) => {
  try {
    const value = await runInWorld({ webContents, fn: atlasStamp, signal })
    if (value === null || typeof value !== 'object') return undefined
    return {
      url: String(value.url),
      mutations: Number(value.mutations),
      nodes: Number(value.nodes),
    }
  } catch {
    return undefined
  }
}

const unchanged = ({ cached, stamp }) =>
  cached.url === stamp.url && cached.mutations === stamp.mutations && cached.nodes === stamp.nodes

export const rememberSnapshot = async ({ webContents, data, signal }) => {
  const stamp = await stampOf({ webContents, signal })
  if (stamp === undefined || data === null || typeof data !== 'object') {
    stamps.delete(webContents)
    return
  }
  stamps.set(webContents, { stamp, comparable: comparableOf(data) })
}

export const cachedComparableOf = async ({ webContents, signal }) => {
  const cached = stamps.get(webContents)
  if (cached === undefined) return undefined
  const stamp = await stampOf({ webContents, signal })
  if (stamp === undefined || !unchanged({ cached: cached.stamp, stamp })) return undefined
  return cached.comparable
}

export const baselineOf = async ({ webContents, signal }) => {
  try {
    const cached = await cachedComparableOf({ webContents, signal })
    if (cached !== undefined) return cached
    const data = await snapshotDataOf({ webContents })
    await rememberSnapshot({ webContents, data, signal })
    return comparableOf(data)
  } catch {
    return undefined
  }
}
