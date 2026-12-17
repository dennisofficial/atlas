export const installPageGlobals = () => {
  const state = (globalThis.atlasPage ??= { next: 1, byElement: new WeakMap(), byRef: new Map() })
  const squash = (text) =>
    String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim()
  const cap = (text, limit) => (text.length > limit ? text.slice(0, limit) : text)
  const isInputOf = (el, types) =>
    el.tagName === 'INPUT' && types.includes((el.getAttribute('type') ?? 'text').toLowerCase())

  const refOf = (el) => {
    const known = state.byElement.get(el)
    if (known !== undefined) {
      state.byRef.set(known, new WeakRef(el))
      return known
    }
    const ref = `e${state.next}`
    state.next += 1
    state.byElement.set(el, ref)
    state.byRef.set(ref, new WeakRef(el))
    return ref
  }

  const lookup = (ref) => {
    const held = state.byRef.get(ref)
    const el = held === undefined ? undefined : held.deref()
    return el?.isConnected ? el : null
  }

  const insideSection = (el) => el.closest('article, section, main') !== null

  const explicitRole = (el) => {
    const role = el.getAttribute('role')
    if (role === null) return undefined
    const first = squash(role).split(' ')[0]
    return first === '' ? undefined : first
  }

  const labelledByText = (el) => {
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

  const textOf = (el) => {
    let out = ''
    const visit = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          out += child.nodeValue
          continue
        }
        if (child.nodeType !== 1) continue
        const tag = child.tagName.toUpperCase()
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') continue
        if (tag === 'IMG') {
          out += ` ${child.getAttribute('alt') ?? ''} `
          continue
        }
        if (child.shadowRoot !== null) {
          visit(child.shadowRoot)
          continue
        }
        visit(child)
      }
    }
    visit(el)
    return squash(out)
  }

  const isField = (role) =>
    [
      'textbox',
      'searchbox',
      'checkbox',
      'radio',
      'combobox',
      'listbox',
      'slider',
      'spinbutton',
      'switch',
    ].includes(role)

  const LANDMARK_ROLES = [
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
  ]

  const nameOf = (el, role) => {
    const labelled = labelledByText(el)
    if (labelled !== '') return cap(labelled, 80)
    const aria = squash(el.getAttribute('aria-label'))
    if (aria !== '') return cap(aria, 80)
    if (isInputOf(el, ['submit', 'button', 'reset']) && squash(el.value) !== '')
      return cap(squash(el.value), 80)
    if (isField(role)) {
      const labels =
        el.labels === undefined
          ? ''
          : Array.from(el.labels)
              .map((l) => l.textContent)
              .join(' ')
      if (squash(labels) !== '') return cap(squash(labels), 80)
      const placeholder = squash(el.getAttribute('placeholder'))
      if (placeholder !== '') return cap(placeholder, 80)
    } else if (!LANDMARK_ROLES.includes(role)) {
      const text = textOf(el)
      if (text !== '') return cap(text, 80)
    }
    const title = squash(el.getAttribute('title'))
    return title === '' ? '' : cap(title, 80)
  }

  const roleOf = (el) => {
    const explicit = explicitRole(el)
    if (explicit !== undefined) return explicit
    const tag = el.tagName.toLowerCase()
    if (tag === 'input') {
      const type = (el.getAttribute('type') ?? 'text').toLowerCase()
      if (type === 'hidden') return 'skip'
      if (['submit', 'button', 'reset', 'image'].includes(type)) return 'button'
      if (type === 'checkbox' || type === 'radio') return type
      if (type === 'range') return 'slider'
      if (type === 'search') return 'searchbox'
      return 'textbox'
    }
    if (tag === 'a') return el.hasAttribute('href') ? 'link' : undefined
    if (tag === 'button' || tag === 'summary') return 'button'
    if (tag === 'textarea') return 'textbox'
    if (tag === 'select') return 'combobox'
    if (tag.length === 2 && tag[0] === 'h' && tag[1] >= '1' && tag[1] <= '6') return 'heading'
    if (tag === 'img') return el.hasAttribute('alt') ? 'img' : undefined
    if (tag === 'nav') return 'navigation'
    if (tag === 'main') return 'main'
    if (tag === 'header') return insideSection(el) ? undefined : 'banner'
    if (tag === 'footer') return insideSection(el) ? undefined : 'contentinfo'
    if (tag === 'aside') return 'complementary'
    if (tag === 'form') return 'form'
    if (tag === 'dialog') return 'dialog'
    if (tag === 'table') return 'table'
    if (tag === 'tr') return 'row'
    if (tag === 'iframe') return 'iframe'
    if (tag === 'svg') {
      const named = el.getAttribute('aria-label') !== null || el.querySelector('title') !== null
      return named ? 'img' : undefined
    }
    if (tag === 'section' || tag === 'article') {
      if (nameOf(el, tag) === '') return undefined
      return tag === 'article' ? 'article' : 'region'
    }
    if (el.isContentEditable === true) return 'textbox'
    return undefined
  }

  const clickableOf = (el) => {
    const tabindex = el.getAttribute('tabindex')
    if (tabindex !== null && Number(tabindex) >= 0) return true
    let style
    try {
      style = getComputedStyle(el)
    } catch {
      return false
    }
    if (style.cursor !== 'pointer') return false
    if (el.parentElement === null) return true
    try {
      return getComputedStyle(el.parentElement).cursor !== 'pointer'
    } catch {
      return false
    }
  }

  const describeOf = (el) => {
    const role = roleOf(el) ?? (clickableOf(el) ? 'clickable' : 'element')
    const name = nameOf(el, role)
    return name === '' ? role : `${role} "${name}"`
  }

  const statesOf = (el, role) => {
    const parts = []
    const password = isInputOf(el, ['password'])
    const value = () => {
      if (role === 'combobox' || role === 'listbox') {
        const chosen = el.selectedOptions === undefined ? undefined : el.selectedOptions[0]
        return chosen === undefined ? squash(el.value) : squash(chosen.textContent)
      }
      if (role === 'textbox' || role === 'searchbox')
        return squash(typeof el.value === 'string' ? el.value : el.textContent)
      return ''
    }
    if (['textbox', 'searchbox', 'combobox', 'listbox'].includes(role) && !password) {
      const shown = cap(value(), 40)
      if (shown !== '') parts.push(`value="${shown}"`)
    }
    if (['checkbox', 'radio', 'switch'].includes(role)) {
      const checked = el.checked === true || el.getAttribute('aria-checked') === 'true'
      parts.push(checked ? 'checked' : 'unchecked')
    }
    const expanded = el.getAttribute('aria-expanded')
    if (expanded === 'true') parts.push('expanded')
    if (expanded === 'false') parts.push('collapsed')
    if (el.getAttribute('aria-selected') === 'true') parts.push('selected')
    if (el.disabled === true || el.getAttribute('aria-disabled') === 'true') parts.push('disabled')
    if (el.required === true || el.getAttribute('aria-required') === 'true') parts.push('required')
    return parts
  }

  const activeOf = () => {
    let active = document.activeElement
    while (
      active !== null &&
      active.shadowRoot !== null &&
      active.shadowRoot.activeElement !== null
    )
      active = active.shadowRoot.activeElement
    return active
  }

  globalThis.atlasPageRef = refOf
  globalThis.atlasPageLookup = lookup
  globalThis.atlasPageRole = roleOf
  globalThis.atlasPageName = nameOf
  globalThis.atlasPageText = textOf
  globalThis.atlasPageDescribe = describeOf
  globalThis.atlasPageStates = statesOf
  globalThis.atlasPageClickable = clickableOf
  globalThis.atlasPageActive = activeOf
  globalThis.atlasPageSquash = squash
  globalThis.atlasPageCap = cap
}
