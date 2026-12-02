export const SUPPLEMENTAL_SHORTCUTS = Object.freeze({
  NextTab: 'next-tab',
  PreviousTab: 'previous-tab',
  Stop: 'stop',
})

const DESTRUCTIVE_KEYS = ['w', 't']

const isPrimary = ({ platform, control, meta }) =>
  platform === 'darwin' ? meta && !control : control && !meta

export function supplementalShortcutOf({ input, platform = process.platform } = {}) {
  if (input === undefined || input === null) return undefined
  if (input.type !== 'keyDown') return undefined
  if (input.isAutoRepeat === true || input.isComposing === true) return undefined
  const control = input.control === true
  const meta = input.meta === true
  const shift = input.shift === true
  const alt = input.alt === true
  const primary = isPrimary({ platform, control, meta })
  const plain = !control && !meta && !shift && !alt
  if (input.key === 'Escape' && plain) return SUPPLEMENTAL_SHORTCUTS.Stop
  if (input.key === 'Tab' && control && !meta && !alt) {
    return shift ? SUPPLEMENTAL_SHORTCUTS.PreviousTab : SUPPLEMENTAL_SHORTCUTS.NextTab
  }
  if (alt && !shift && primary && (input.key === 'ArrowLeft' || input.key === 'ArrowRight')) {
    return input.key === 'ArrowLeft'
      ? SUPPLEMENTAL_SHORTCUTS.PreviousTab
      : SUPPLEMENTAL_SHORTCUTS.NextTab
  }
  return undefined
}

export function shouldSuppressShortcut({ input, platform = process.platform } = {}) {
  if (input === undefined || input === null) return false
  if (input.type !== 'keyDown') return false
  if (input.isAutoRepeat !== true || input.isComposing === true) return false
  const control = input.control === true
  const meta = input.meta === true
  if (!isPrimary({ platform, control, meta })) return false
  if (input.alt === true || input.shift === true) return false
  const key = typeof input.key === 'string' ? input.key.toLowerCase() : ''
  const code = typeof input.code === 'string' ? input.code.toLowerCase() : ''
  return DESTRUCTIVE_KEYS.includes(key) || code === 'keyw' || code === 'keyt'
}
