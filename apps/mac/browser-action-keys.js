import { BrowserActionError, createGuard } from './browser-action-page.js'
import { dispatchKeyEventOf, focusedInputSessionOf } from './browser-cdp-input.js'

const MODIFIER_BITS = Object.freeze({ Shift: 8, Control: 2, Alt: 1, Meta: 4 })

const NAMED = Object.freeze({
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  Up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  Down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  Left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  Right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 },
  PageUp: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
})

const FUNCTION_KEY = /^F([1-9]|1[0-2])$/

const MAC_EDIT = Object.freeze({
  a: { plain: 'selectAll' },
  c: { plain: 'copy' },
  v: { plain: 'paste' },
  x: { plain: 'cut' },
  z: { plain: 'undo', shift: 'redo' },
})

const codeOfChar = (char) => {
  if (/^[a-z]$/i.test(char)) return `Key${char.toUpperCase()}`
  if (/^[0-9]$/.test(char)) return `Digit${char}`
  return ''
}

const printableOf = (char) => ({
  key: char,
  code: codeOfChar(char),
  keyCode: char.toUpperCase().charCodeAt(0),
  text: char,
})

const baseOf = (name) => {
  if (name === ' ') return NAMED.Space
  if (Object.hasOwn(NAMED, name)) return NAMED[name]
  const fn = FUNCTION_KEY.exec(name)
  if (fn !== null) {
    const keyCode = 111 + Number(fn[1])
    return { key: name, code: name, keyCode }
  }
  if (name.length === 1) return printableOf(name)
  return undefined
}

export const parseKeyChord = (key) => {
  if (typeof key !== 'string' || key === '') return undefined
  if (key.length === 1) {
    const single = baseOf(key)
    return single === undefined ? undefined : { base: single, modifiers: [] }
  }
  const parts = key.split('+')
  const name = parts.at(-1)
  const modifiers = parts.slice(0, -1)
  if (name === undefined || name === '') return undefined
  if (!modifiers.every((part) => Object.hasOwn(MODIFIER_BITS, part))) return undefined
  const base = baseOf(name)
  return base === undefined ? undefined : { base, modifiers }
}

export const macEditCommandOf = ({ key, modifiers, platform = process.platform }) => {
  if (platform !== 'darwin') return undefined
  if (!modifiers.includes('Meta')) return undefined
  if (modifiers.some((part) => part !== 'Meta' && part !== 'Shift')) return undefined
  const edit = MAC_EDIT[key.toLowerCase()]
  if (edit === undefined) return undefined
  return modifiers.includes('Shift') ? edit.shift : edit.plain
}

const holdsCharacterModifier = (modifiers) =>
  modifiers.some((part) => part === 'Control' || part === 'Meta')

const textOfChord = ({ chord, modifiers }) => {
  if (chord.base.text === undefined) return undefined
  if (holdsCharacterModifier(modifiers)) return undefined
  if (chord.base.text === ' ' && modifiers.length > 0) return undefined
  return chord.base.text
}

const sendChord = async ({ webContents, sessionId, chord, modifiers, text, commands }) => {
  const bits = modifiers.reduce((total, part) => total + MODIFIER_BITS[part], 0)
  const params = {
    key: chord.base.key,
    code: chord.base.code,
    windowsVirtualKeyCode: chord.base.keyCode,
    nativeVirtualKeyCode: chord.base.keyCode,
    modifiers: bits,
  }
  await dispatchKeyEventOf({
    webContents,
    sessionId,
    params: {
      ...params,
      type: 'keyDown',
      ...(text === undefined ? {} : { text }),
      ...(commands === undefined ? {} : { commands }),
    },
  })
  await dispatchKeyEventOf({ webContents, sessionId, params: { ...params, type: 'keyUp' } })
}

export const pressKey = async ({ webContents, input, signal, platform = process.platform }) => {
  const key = input?.key
  const chord = parseKeyChord(key)
  if (chord === undefined) throw new BrowserActionError('That key is not supported')
  const command = macEditCommandOf({ key: chord.base.key, modifiers: chord.modifiers, platform })
  const modifiers = [...chord.modifiers]
  if (command === undefined && /^[A-Z]$/.test(chord.base.key) && !modifiers.includes('Shift'))
    modifiers.push('Shift')
  const text = textOfChord({ chord, modifiers })
  const commands = command === undefined ? undefined : [command]
  const guard = createGuard({ webContents, signal })
  try {
    guard.check()
    const sessionId = await focusedInputSessionOf({ webContents })
    guard.check()
    await sendChord({ webContents, sessionId, chord, modifiers, text, commands })
    return `Pressed ${key}`
  } finally {
    guard.release()
  }
}
