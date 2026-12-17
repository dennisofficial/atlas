export const snapshotWalker = (scopeRef) => {
  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'HEAD',
    'META',
    'LINK',
    'TITLE',
  ])
  const TRANSPARENT_TAGS = new Set([
    'UL',
    'OL',
    'LI',
    'DL',
    'DT',
    'DD',
    'TBODY',
    'THEAD',
    'TFOOT',
    'COLGROUP',
  ])
  const CONTROL_ROLES = new Set([
    'link',
    'button',
    'textbox',
    'searchbox',
    'checkbox',
    'radio',
    'combobox',
    'listbox',
    'option',
    'slider',
    'spinbutton',
    'switch',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'treeitem',
  ])
  const LANDMARK_ROLES = new Set([
    'navigation',
    'main',
    'banner',
    'contentinfo',
    'complementary',
    'form',
    'dialog',
    'region',
    'article',
    'table',
  ])
  const CONTROL_SELECTOR =
    'a[href],button,input,select,textarea,summary,[role],[tabindex],[contenteditable="true"]'
  const ITEM_LIMIT = 5000
  const NODE_LIMIT = 20000
  const TEXT_LIMIT = 300
  const items = []
  const buffer = { text: '', depth: 0 }
  let visited = 0

  const push = (depth, kind, line) => {
    if (items.length >= ITEM_LIMIT) return
    items.push({ depth, kind, line })
  }

  const exhausted = () => items.length >= ITEM_LIMIT || visited >= NODE_LIMIT

  const flush = () => {
    const text = globalThis.atlasPageSquash(buffer.text)
    buffer.text = ''
    if (text === '') return
    push(buffer.depth, 'text', `text: ${text.slice(0, TEXT_LIMIT)}`)
  }

  const visible = (el) => {
    try {
      return el.checkVisibility({ visibilityProperty: true })
    } catch {
      return true
    }
  }

  const blockOf = (el) => {
    try {
      return !getComputedStyle(el).display.startsWith('inline')
    } catch {
      return true
    }
  }

  const childrenOf = (el) =>
    el.shadowRoot === null ? Array.from(el.childNodes) : Array.from(el.shadowRoot.childNodes)

  const controlLine = (el, role) => {
    const ref = globalThis.atlasPageRef(el)
    const name = globalThis.atlasPageName(el, role)
    const head = name === '' ? role : `${role} "${name}"`
    const states = globalThis.atlasPageStates(el, role)
    return states.length === 0 ? `${head} @${ref}` : `${head} @${ref} ${states.join(' ')}`
  }

  const walk = (node, depth) => {
    if (exhausted()) return
    if (node.nodeType === 3) {
      if (buffer.text === '') buffer.depth = depth
      buffer.text += node.nodeValue
      return
    }
    if (node.nodeType !== 1) return
    const el = node
    visited += 1
    if (visited > NODE_LIMIT) return
    const tag = el.tagName.toUpperCase()
    if (SKIP_TAGS.has(tag)) return
    if (el.getAttribute('aria-hidden') === 'true') return
    if (!visible(el)) return
    const role = globalThis.atlasPageRole(el)
    if (tag === 'SVG') {
      if (role === 'img') {
        flush()
        push(depth, 'text', `img "${globalThis.atlasPageName(el, 'img')}"`)
      }
      return
    }
    if (role === 'skip') return
    if (blockOf(el)) flush()
    if (CONTROL_ROLES.has(role)) {
      push(depth, 'control', controlLine(el, role))
      return
    }
    if (role === undefined && globalThis.atlasPageClickable(el)) {
      push(depth, 'control', controlLine(el, 'clickable'))
      return
    }
    if (role === 'heading') {
      const level = Number(tag[1]) >= 1 && Number(tag[1]) <= 6 ? Number(tag[1]) : 2
      const name = globalThis.atlasPageName(el, 'heading') || globalThis.atlasPageText(el)
      push(depth, 'heading', `heading "${name}" [h${level}]`)
      return
    }
    if (role === 'img') {
      push(depth, 'text', `img "${globalThis.atlasPageName(el, 'img')}"`)
      return
    }
    if (role === 'iframe') {
      const name = globalThis.atlasPageName(el, 'iframe')
      push(depth, 'text', `iframe "${name}" (not readable: use screenshot and x/y)`)
      return
    }
    if (LANDMARK_ROLES.has(role)) {
      const name = globalThis.atlasPageName(el, role)
      const ref = globalThis.atlasPageRef(el)
      push(depth, 'landmark', name === '' ? `${role} @${ref}` : `${role} "${name}" @${ref}`)
      for (const child of childrenOf(el)) walk(child, depth + 1)
      return
    }
    if (tag === 'TR') {
      if (el.querySelector(CONTROL_SELECTOR) === null) {
        const cells = Array.from(el.children).map((cell) =>
          globalThis.atlasPageSquash(cell.textContent).slice(0, 120),
        )
        push(depth, 'text', `row: ${cells.join(' | ')}`)
        return
      }
      for (const child of childrenOf(el)) walk(child, depth)
      return
    }
    if (TRANSPARENT_TAGS.has(tag) || role === 'list' || role === 'listitem') {
      for (const child of childrenOf(el)) walk(child, depth)
      return
    }
    for (const child of childrenOf(el)) walk(child, depth)
  }

  const scoped =
    scopeRef === undefined || scopeRef === null ? null : globalThis.atlasPageLookup(scopeRef)
  if (scoped === null && scopeRef !== undefined && scopeRef !== null) return { missing: true }
  if (scoped === null) {
    if (document.body !== null) for (const child of childrenOf(document.body)) walk(child, 0)
  } else {
    walk(scoped, 0)
  }
  flush()

  return {
    items,
    title: document.title,
    url: location.href,
    scrollY: Math.round(window.scrollY),
    scrollMax: Math.round(Math.max(0, document.documentElement.scrollHeight - window.innerHeight)),
  }
}
