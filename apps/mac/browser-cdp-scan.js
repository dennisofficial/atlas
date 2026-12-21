import { BrowserActionError } from './browser-action-page.js'
import { documentNodeOf } from './browser-cdp-frames.js'
import { refFor } from './browser-cdp-refs.js'

const SCAN_ATTRIBUTE = 'data-atlas-scan'

export function atlasScan() {
  const FIELD_SELECTOR =
    'a[href],button,input:not([type="hidden"]),select,textarea,[role],[tabindex],[contenteditable="true"]'
  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'HEAD',
    'META',
    'LINK',
    'TITLE',
    'IFRAME',
    'A',
    'BUTTON',
    'INPUT',
    'SELECT',
    'TEXTAREA',
    'SUMMARY',
  ])
  const squash = (text) =>
    String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim()
  const cap = (text, limit) => (text.length > limit ? text.slice(0, limit) : text)
  const visible = (el) => {
    try {
      return el.checkVisibility({ visibilityProperty: true })
    } catch {
      return true
    }
  }
  const labelledBy = (el) => {
    const ids = squash(el.getAttribute('aria-labelledby')).split(' ').filter(Boolean)
    if (ids.length === 0) return ''
    const root = el.getRootNode()
    return squash(
      ids
        .map((id) => {
          const target = typeof root.getElementById === 'function' ? root.getElementById(id) : null
          return target === null ? '' : target.textContent
        })
        .join(' '),
    )
  }
  const nameOf = (el) => {
    const labelled = labelledBy(el)
    if (labelled !== '') return cap(labelled, 80)
    const aria = squash(el.getAttribute('aria-label'))
    if (aria !== '') return cap(aria, 80)
    const text = squash(el.textContent)
    if (text !== '') return cap(text, 80)
    const title = squash(el.getAttribute('title'))
    return title === '' ? '' : cap(title, 80)
  }
  const cursorOf = (el) => {
    try {
      return getComputedStyle(el).cursor
    } catch {
      return 'auto'
    }
  }
  const candidates = []
  const consider = (el) => {
    const tag = el.tagName.toUpperCase()
    if (SKIP_TAGS.has(tag)) return false
    if (el.hasAttribute('role')) return false
    if (el.isContentEditable === true) return false
    if (!visible(el)) return false
    const tabindex = el.getAttribute('tabindex')
    const byTab = tabindex !== null && Number(tabindex) >= 0
    const byClick = el.hasAttribute('onclick')
    let byCursor = cursorOf(el) === 'pointer'
    if (byCursor && el.parentElement !== null && cursorOf(el.parentElement) === 'pointer')
      byCursor = false
    if (!byTab && !byClick && !byCursor) return false
    if (Array.from(el.querySelectorAll(FIELD_SELECTOR)).some(visible)) return false
    const token = String(candidates.length)
    el.setAttribute('data-atlas-scan', token)
    candidates.push({ token, name: nameOf(el) })
    return true
  }
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (candidates.length >= 2000) return
      if (consider(el)) continue
      if (el.shadowRoot !== null) visit(el.shadowRoot)
    }
  }
  visit(document)
  return { candidates }
}

const clearScanCode = `document.querySelectorAll('[${SCAN_ATTRIBUTE}]').forEach((el) => el.removeAttribute('${SCAN_ATTRIBUTE}'))`

const evaluateInFrame = async ({ frameState, frameId, expression }) => {
  const frame = frameState.frames.get(frameId)
  const world = await frameState.cdp.send(
    'Page.createIsolatedWorld',
    { frameId, worldName: 'atlas-scan' },
    frame?.sessionId,
  )
  const answer = await frameState.cdp.send(
    'Runtime.evaluate',
    {
      expression,
      returnByValue: true,
      contextId: world?.executionContextId,
    },
    frame?.sessionId,
  )
  if (answer?.exceptionDetails !== undefined && answer?.exceptionDetails !== null)
    throw new BrowserActionError('The page could not be read')
  return answer?.result?.value
}

const treeOf = async ({ frameState, document }) => {
  const answer = await frameState.cdp.send(
    'DOM.describeNode',
    { nodeId: document.nodeId, depth: -1 },
    document.sessionId,
  )
  const parentOf = new Map()
  const marked = new Map()
  const visit = (node, parentBackend) => {
    if (node === undefined || node === null) return
    const backend = Number(node.backendNodeId)
    const known = Number.isFinite(backend)
    if (known && parentBackend !== undefined) parentOf.set(backend, parentBackend)
    const attributes = Array.isArray(node.attributes) ? node.attributes : []
    for (let index = 0; index + 1 < attributes.length; index += 2) {
      if (attributes[index] === SCAN_ATTRIBUTE && known)
        marked.set(String(attributes[index + 1]), backend)
    }
    const nextParent = known ? backend : parentBackend
    for (const child of node.children ?? []) visit(child, nextParent)
    for (const root of node.shadowRoots ?? []) visit(root, nextParent)
  }
  visit(answer?.node, undefined)
  return { parentOf, marked }
}

const anchorOf = ({ backendNodeId, parentOf, placements }) => {
  let current = Number(backendNodeId)
  for (let step = 0; step < 256 && Number.isFinite(current); step += 1) {
    const known = placements.get(`b:${current}`)
    if (known !== undefined) return known
    current = parentOf.get(current)
  }
  return undefined
}

const candidatesOf = async ({ frameState, frameId, document }) => {
  const answer = await evaluateInFrame({
    frameState,
    frameId,
    expression: `(${atlasScan.toString()})()`,
  })
  const candidates = Array.isArray(answer?.candidates) ? answer.candidates : []
  if (candidates.length === 0) return { entries: [], tree: undefined }
  const tree = await treeOf({ frameState, document })
  const entries = []
  for (const candidate of candidates) {
    const backendNodeId = tree.marked.get(String(candidate.token))
    if (backendNodeId === undefined) continue
    entries.push({ ...candidate, backendNodeId })
  }
  await evaluateInFrame({ frameState, frameId, expression: clearScanCode })
  return { entries, tree }
}

export const scanIntoItems = async ({ frameState, frameId, items, placements, emitted }) => {
  let document
  try {
    document = await documentNodeOf({ frameState, frameId })
  } catch {
    return
  }
  if (document === undefined) return
  const { entries, tree } = await candidatesOf({ frameState, frameId, document })
  if (entries.length === 0 || tree === undefined) return
  const frame = frameState.frames.get(frameId)
  const insertions = []
  let order = 0
  for (const entry of entries) {
    if (emitted.has(entry.backendNodeId)) continue
    let anchor
    try {
      anchor = anchorOf({
        backendNodeId: tree.parentOf.get(entry.backendNodeId),
        parentOf: tree.parentOf,
        placements,
      })
    } catch {
      anchor = undefined
    }
    const depth = anchor === undefined ? 0 : anchor.childDepth
    const at = anchor === undefined ? items.length : anchor.endIndex
    const describe = entry.name === '' ? 'clickable' : `clickable "${entry.name}"`
    const ref = refFor({
      webContents: frameState.webContents,
      frameId,
      loaderId: frame?.loaderId,
      backendNodeId: entry.backendNodeId,
      describe,
    })
    insertions.push({
      at,
      order,
      item: {
        depth,
        kind: 'control',
        line: ref === undefined ? describe : `${describe} @${ref}`,
        backendNodeId: entry.backendNodeId,
        role: 'clickable',
        name: entry.name,
        ...(ref === undefined ? {} : { ref }),
      },
    })
    order += 1
  }
  for (const insertion of insertions.sort(
    (left, right) => right.at - left.at || right.order - left.order,
  )) {
    items.splice(insertion.at, 0, insertion.item)
  }
}
