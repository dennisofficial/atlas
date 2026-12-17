import { BrowserActionError, createGuard } from './browser-action-page.js'

const TEXT_LIMIT = 4000
const TARGET_LIMIT = 80

export const inspectPageInRenderer = () => {
  const labelOf = (element) => {
    const aria = element.getAttribute('aria-label')
    if (aria !== null && aria.trim() !== '') return aria.trim()
    const placeholder = element.getAttribute('placeholder')
    if (placeholder !== null && placeholder.trim() !== '') return placeholder.trim()
    if (element.tagName === 'INPUT' && element.type === 'password') return ''
    const value = element.value
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
    const text = element.textContent
    if (typeof text === 'string' && text.trim() !== '') return text.trim()
    const alt = element.getAttribute('alt')
    if (alt !== null && alt.trim() !== '') return alt.trim()
    const title = element.getAttribute('title')
    if (title !== null && title.trim() !== '') return title.trim()
    return ''
  }
  const centerOf = (rect) => {
    const left = Math.max(0, rect.left)
    const top = Math.max(0, rect.top)
    const right = Math.min(window.innerWidth, rect.right)
    const bottom = Math.min(window.innerHeight, rect.bottom)
    if (right - left < 1 || bottom - top < 1) return null
    return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) }
  }
  const visible = (element) =>
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const selector = 'a,button,input,select,textarea,[role="button"],[contenteditable="true"]'
  const targets = []
  for (const element of document.querySelectorAll(selector)) {
    if (targets.length >= 80) break
    const point = centerOf(element.getBoundingClientRect())
    if (point === null || !visible(element)) continue
    if (!element.contains(document.elementFromPoint(point.x, point.y))) continue
    targets.push({
      tag: element.tagName.toLowerCase(),
      label: labelOf(element).replace(/\s+/g, ' ').slice(0, 80),
      ...point,
    })
  }
  const nodes = document.createTreeWalker(document.body ?? document, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let text = ''
  for (let node = nodes.nextNode(); node !== null && text.length < 4000; node = nodes.nextNode()) {
    if (!node.parentElement || !node.nodeValue.trim()) continue
    range.selectNodeContents(node)
    if (centerOf(range.getBoundingClientRect()) === null || !visible(node.parentElement)) continue
    text += `${node.nodeValue.slice(0, 4000).replace(/\s+/g, ' ').trim()} `
  }
  return { text: text.slice(0, 4000).trim(), targets }
}

const isTargetOf = (target) =>
  target !== null &&
  typeof target === 'object' &&
  typeof target.tag === 'string' &&
  Number.isFinite(target.x) &&
  Number.isFinite(target.y)

const targetLineOf = (target, index) => {
  const tag = target.tag.slice(0, 20)
  const label =
    typeof target.label === 'string' ? target.label.replace(/\s+/g, ' ').slice(0, 80) : ''
  const named = label === '' ? '' : ` "${label}"`
  return `${index + 1}. ${tag}${named} at ${Math.round(target.x)}, ${Math.round(target.y)}`
}

export const inspectPage = async ({ webContents, signal }) => {
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    let data
    try {
      data = await webContents.executeJavaScript(`(${inspectPageInRenderer.toString()})()`)
    } catch {
      throw new BrowserActionError('The page could not be inspected')
    }
    guard.check()
    if (data === null || typeof data !== 'object') {
      throw new BrowserActionError('The page could not be inspected')
    }
    const text = typeof data.text === 'string' ? data.text.slice(0, TEXT_LIMIT) : ''
    const targets = Array.isArray(data.targets)
      ? data.targets.filter(isTargetOf).slice(0, TARGET_LIMIT)
      : []
    const lines = [
      'Page text:',
      text === '' ? '(empty)' : text,
      '',
      'Targets:',
      ...(targets.length === 0 ? ['(none)'] : targets.map(targetLineOf)),
    ]
    return lines.join('\n')
  } finally {
    guard.release()
  }
}
