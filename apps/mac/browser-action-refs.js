import { BrowserActionError } from './browser-action-page.js'
import { runInWorld } from './browser-action-world.js'

export const VALUE_LIMIT = 40

const missing = (ref) => `Ref ${ref} is no longer on the page. Take a new snapshot.`

export const resolvePoint = ({ ref, keepScroll }) => {
  const el = globalThis.atlasPageLookup(ref)
  if (el === null) return { error: `Ref ${ref} is no longer on the page. Take a new snapshot.` }
  const shown = el.getBoundingClientRect()
  const inView =
    shown.width >= 1 &&
    shown.height >= 1 &&
    shown.top >= 0 &&
    shown.left >= 0 &&
    shown.bottom <= window.innerHeight &&
    shown.right <= window.innerWidth
  if (!(keepScroll === true && inView))
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const rect = el.getBoundingClientRect()
  const left = Math.max(0, rect.left)
  const top = Math.max(0, rect.top)
  const right = Math.min(window.innerWidth, rect.right)
  const bottom = Math.min(window.innerHeight, rect.bottom)
  if (rect.width < 1 || rect.height < 1 || right - left < 1 || bottom - top < 1)
    return { error: `Ref ${ref} has no visible area` }
  const x = (left + right) / 2
  const y = (top + bottom) / 2
  let hit = document.elementFromPoint(x, y)
  while (hit !== null && hit.shadowRoot !== null) {
    const inner = hit.shadowRoot.elementFromPoint(x, y)
    if (inner === null || inner === hit) break
    hit = inner
  }
  const composedAncestorOf = (ancestor, node) => {
    let current = node
    while (current !== null && current !== undefined) {
      if (current === ancestor) return true
      current = current.assignedSlot ?? current.parentNode ?? current.host ?? null
    }
    return false
  }
  const inside = hit !== null && (composedAncestorOf(el, hit) || composedAncestorOf(hit, el))
  if (!inside) return { error: `Ref ${ref} is covered by another element` }
  return { x: Math.round(x), y: Math.round(y), describe: globalThis.atlasPageDescribe(el) }
}

export const focusField = ({ ref, select }) => {
  const el = globalThis.atlasPageLookup(ref)
  if (el === null) return { error: `Ref ${ref} is no longer on the page. Take a new snapshot.` }
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  el.focus()
  if (select === true) {
    if (typeof el.select === 'function') el.select()
    else if (el.isContentEditable === true) {
      const range = document.createRange()
      range.selectNodeContents(el)
      const selection = window.getSelection()
      if (selection !== null) {
        selection.removeAllRanges()
        selection.addRange(range)
      }
    }
  }
  if (globalThis.atlasPageActive() !== el) return { error: `Ref ${ref} cannot take focus` }
  const password = el.tagName === 'INPUT' && el.type === 'password'
  return { ok: true, password }
}

export const readField = ({ ref, limit }) => {
  const el = globalThis.atlasPageLookup(ref)
  if (el === null) return { error: `Ref ${ref} is no longer on the page. Take a new snapshot.` }
  const password = el.tagName === 'INPUT' && el.type === 'password'
  const raw = typeof el.value === 'string' ? el.value : (el.textContent ?? '')
  const value = password
    ? ''
    : globalThis.atlasPageCap(globalThis.atlasPageSquash(raw), Number(limit))
  return { value, length: raw.length, password }
}

export const chooseOption = ({ ref, text }) => {
  const el = globalThis.atlasPageLookup(ref)
  if (el === null) return { error: `Ref ${ref} is no longer on the page. Take a new snapshot.` }
  if (el.tagName !== 'SELECT')
    return {
      error: `Ref ${ref} is not a native select. Click it to open its list, then snapshot to find the option.`,
    }
  const labelOf = (option) => globalThis.atlasPageSquash(option.label || option.textContent)
  const wanted = globalThis.atlasPageSquash(text).toLowerCase()
  const options = Array.from(el.options).filter((option) => !option.disabled)
  const containing =
    wanted === '' ? [] : options.filter((option) => labelOf(option).toLowerCase().includes(wanted))
  const chosen =
    options.find((option) => option.value === text) ??
    options.find((option) => labelOf(option).toLowerCase() === wanted) ??
    (containing.length === 1 ? containing[0] : undefined)
  if (chosen === undefined) {
    const listed = (containing.length > 1 ? containing : options).slice(0, 60)
    const names = listed.map((option) => `"${labelOf(option)}"`).join(', ')
    const rest = (containing.length > 1 ? containing : options).length - listed.length
    const more = rest > 0 ? ` and ${rest} more` : ''
    const head =
      containing.length > 1
        ? `"${text}" matches several options in ${ref}`
        : `Ref ${ref} has no option "${text}"`
    return { error: `${head}. Pick one by its label: ${names}${more}.` }
  }
  chosen.selected = true
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return { ok: true, label: labelOf(chosen) }
}

export const scrollToRef = (ref) => {
  const el = globalThis.atlasPageLookup(ref)
  if (el === null) return { error: `Ref ${ref} is no longer on the page. Take a new snapshot.` }
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  return { x: Math.round(window.scrollX), y: Math.round(window.scrollY) }
}

const outcomeOf = ({ outcome, ref }) => {
  if (outcome === null || typeof outcome !== 'object') throw new BrowserActionError(missing(ref))
  if (typeof outcome.error === 'string') throw new BrowserActionError(outcome.error)
  return outcome
}

export const refPointOf = async ({ webContents, ref, signal, keepScroll = false }) => {
  const outcome = outcomeOf({
    outcome: await runInWorld({
      webContents,
      fn: resolvePoint,
      args: [{ ref, keepScroll }],
      signal,
    }),
    ref,
  })
  if (!Number.isFinite(outcome.x) || !Number.isFinite(outcome.y))
    throw new BrowserActionError(`Ref ${ref} has no visible area`)
  return {
    x: Number(outcome.x),
    y: Number(outcome.y),
    describe: typeof outcome.describe === 'string' ? outcome.describe : 'element',
  }
}

export const focusRef = async ({ webContents, ref, signal, select }) => {
  const outcome = outcomeOf({
    outcome: await runInWorld({
      webContents,
      fn: focusField,
      args: [{ ref, select: select === true }],
      signal,
    }),
    ref,
  })
  return { password: outcome.password === true, select: select === true }
}

export const refValueOf = async ({ webContents, ref, signal, limit = VALUE_LIMIT }) => {
  const outcome = outcomeOf({
    outcome: await runInWorld({ webContents, fn: readField, args: [{ ref, limit }], signal }),
    ref,
  })
  return {
    value: typeof outcome.value === 'string' ? outcome.value : '',
    length: Number(outcome.length) || 0,
    password: outcome.password === true,
  }
}

export const selectRefOption = async ({ webContents, ref, text, signal }) => {
  const outcome = outcomeOf({
    outcome: await runInWorld({ webContents, fn: chooseOption, args: [{ ref, text }], signal }),
    ref,
  })
  return { label: typeof outcome.label === 'string' ? outcome.label : text }
}

export const scrollRefIntoView = async ({ webContents, ref, signal }) => {
  const outcome = outcomeOf({
    outcome: await runInWorld({ webContents, fn: scrollToRef, args: [ref], signal }),
    ref,
  })
  return { x: Number(outcome.x) || 0, y: Number(outcome.y) || 0 }
}
