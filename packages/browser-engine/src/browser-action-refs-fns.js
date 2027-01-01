export function atlasFocus(select) {
  this.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  this.focus()
  if (select === true) {
    if (typeof this.select === 'function') this.select()
    else if (this.isContentEditable === true) {
      const range = document.createRange()
      range.selectNodeContents(this)
      const selection = window.getSelection()
      if (selection !== null) {
        selection.removeAllRanges()
        selection.addRange(range)
      }
    }
  }
  let active = this.getRootNode().activeElement
  while (
    active !== null &&
    active !== undefined &&
    active.shadowRoot !== null &&
    active.shadowRoot.activeElement !== null
  )
    active = active.shadowRoot.activeElement
  return {
    focused: active === this,
    password: this.tagName === 'INPUT' && this.type === 'password',
  }
}

export function atlasRead(limit) {
  const password = this.tagName === 'INPUT' && this.type === 'password'
  const raw = typeof this.value === 'string' ? this.value : (this.textContent ?? '')
  const value = password ? '' : String(raw).replace(/\s+/g, ' ').trim().slice(0, Number(limit))
  return { value, length: raw.length, password }
}

export function atlasChoose(ref, text) {
  const squash = (value) =>
    String(value ?? '')
      .replace(/\s+/g, ' ')
      .trim()
  if (this.tagName !== 'SELECT') return { notSelect: true }
  const labelOf = (option) => squash(option.label || option.textContent)
  const wanted = squash(text).toLowerCase()
  const options = Array.from(this.options).filter((option) => !option.disabled)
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
    return {
      error: containing.length > 1 ? 'several' : 'none',
      names: `${names}${rest > 0 ? ` and ${rest} more` : ''}`,
      ref,
      text,
    }
  }
  chosen.selected = true
  this.dispatchEvent(new Event('input', { bubbles: true }))
  this.dispatchEvent(new Event('change', { bubbles: true }))
  return { label: labelOf(chosen) }
}

export function atlasScroll() {
  this.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  return { x: Math.round(window.scrollX), y: Math.round(window.scrollY) }
}

export function atlasText() {
  // biome-ignore lint/performance/useDomNodeTextContent: innerText leaves out hidden text, which read should not return
  return this?.innerText ?? ''
}

export function atlasOverlaps(other) {
  const composedContains = (ancestor, node) => {
    let current = node
    while (current !== null && current !== undefined) {
      if (current === ancestor) return true
      current = current.assignedSlot ?? current.parentNode ?? current.host ?? null
    }
    return false
  }
  return composedContains(this, other) || composedContains(other, this)
}
