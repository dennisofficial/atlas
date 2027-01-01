import { CHANGE_CAP, indentedOf, itemsOf, noteOf, visibleItemsOf } from './browser-snapshot.js'

const FOLD_MIN = 3

const unchangedFlagsOf = ({ items, before }) => {
  const counts = new Map()
  for (const line of before) counts.set(line, (counts.get(line) ?? 0) + 1)
  return items.map((item) => {
    const count = counts.get(item.line) ?? 0
    if (count === 0) return false
    counts.set(item.line, count - 1)
    return true
  })
}

const foldOf = (run) => ({
  covers: run.length,
  text: `${'  '.repeat(Math.max(0, Math.min(run[0].depth, 40)))}- (${run.length} unchanged lines)`,
})

const shownOf = (item) => ({ covers: 1, text: indentedOf(item) })

const foldedEntriesOf = ({ items, unchanged }) => {
  const entries = []
  let run = []
  const flush = () => {
    if (run.length >= FOLD_MIN) entries.push(foldOf(run))
    else entries.push(...run.map(shownOf))
    run = []
  }
  for (const [index, item] of items.entries()) {
    if (unchanged[index]) {
      run.push(item)
      continue
    }
    flush()
    entries.push(shownOf(item))
  }
  flush()
  return entries
}

export const foldedChangeOf = ({ data, before, cap = CHANGE_CAP }) => {
  const items = visibleItemsOf({ items: itemsOf(data), full: false })
  const entries = foldedEntriesOf({ items, unchanged: unchangedFlagsOf({ items, before }) })
  const lines = []
  let used = 0
  for (const [index, entry] of entries.entries()) {
    if (lines.length > 0 && used + entry.text.length + 1 > cap) {
      lines.push(noteOf(entries.slice(index).reduce((sum, left) => sum + left.covers, 0)))
      break
    }
    lines.push(entry.text)
    used += entry.text.length + 1
  }
  return lines.join('\n')
}
