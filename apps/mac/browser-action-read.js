import { BrowserActionError, throwIfCancelled } from './browser-action-page.js'
import { callOnRef, refTargetOf, resolveObjectOf } from './browser-cdp-refs.js'
import { frameStateOf } from './browser-cdp-frames.js'
import { atlasText } from './browser-action-refs-fns.js'

export const READ_CAP = 6000

const EMPTY = '(no visible text)'

const WRAP_AT = 1000

const wrappedOf = (line) => {
  if (line.length <= WRAP_AT) return [line]
  const pieces = []
  for (let start = 0; start < line.length; start += WRAP_AT)
    pieces.push(line.slice(start, start + WRAP_AT))
  return pieces
}

const normalizedLinesOf = (text) => {
  const lines = []
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.replace(/[ \t]+$/, '')
    if (line.trim() === '') {
      if (lines.length > 0 && lines.at(-1) !== '') lines.push('')
      continue
    }
    lines.push(...wrappedOf(line))
  }
  while (lines.at(-1) === '') lines.pop()
  return lines
}

const notesOf = ({ skipped, dropped, next }) => {
  const notes = []
  if (skipped > 0) notes.push(`(${skipped} earlier lines skipped.)`)
  if (dropped > 0) notes.push(`(${dropped} more lines. Read again with offset ${next} to go on.)`)
  return notes
}

export const formatRead = ({ text, label, offset = 0, cap = READ_CAP }) => {
  const lines = normalizedLinesOf(text)
  const skipped = Math.max(0, Math.floor(Number(offset) || 0))
  const remaining = lines.slice(skipped)
  const head = label === undefined || label === '' ? 'The page text:' : `The text of ${label}:`
  const reserve = notesOf({
    skipped,
    dropped: remaining.length,
    next: skipped + remaining.length,
  }).join(' ').length
  const budget = Math.max(0, cap - head.length - 1 - reserve)
  const kept = []
  let used = 0
  for (const line of remaining) {
    if (kept.length > 0 && used + line.length + 1 > budget) break
    kept.push(line)
    used += line.length + 1
  }
  const dropped = remaining.length - kept.length
  const body = kept.join('\n')
  const notes = notesOf({ skipped, dropped, next: skipped + kept.length })
  return [head, body === '' ? EMPTY : body, ...notes].join('\n')
}

const pageTextOf = async ({ webContents, signal }) => {
  const frameState = await frameStateOf({ webContents })
  const frame = frameState.frames.get(frameState.mainFrameId)
  if (frame === undefined) throw new BrowserActionError('The page could not be read')
  try {
    const answer = await frameState.cdp.send(
      'Runtime.evaluate',
      { expression: 'document.body ? document.body.innerText : ""', returnByValue: true },
      frame.sessionId,
    )
    const value = answer?.result?.value
    return typeof value === 'string' ? value : ''
  } catch {
    throw new BrowserActionError('The page could not be read')
  }
}

const refTextOf = async ({ webContents, ref, signal }) => {
  const target = await refTargetOf({ webContents, ref })
  const objectId = await resolveObjectOf({
    frameState: target.frameState,
    record: target.record,
    sessionId: target.sessionId,
  })
  const text = await callOnRef({
    frameState: target.frameState,
    objectId,
    declaration: atlasText,
    sessionId: target.sessionId,
  })
  return {
    text: typeof text === 'string' ? text : '',
    describe:
      typeof target.record.describe === 'string' && target.record.describe !== ''
        ? target.record.describe
        : 'element',
  }
}

export const readAction = async ({ webContents, input, signal }) => {
  throwIfCancelled(signal)
  const ref = typeof input?.ref === 'string' ? input.ref : undefined
  const offset = Math.max(0, Math.floor(Number(input?.offset) || 0))
  const read =
    ref === undefined
      ? { text: await pageTextOf({ webContents, signal }), describe: undefined }
      : await refTextOf({ webContents, ref, signal })
  throwIfCancelled(signal)
  const label = ref === undefined ? undefined : `${ref} (${read.describe ?? 'element'})`
  return { message: formatRead({ text: read.text, label, offset }) }
}
