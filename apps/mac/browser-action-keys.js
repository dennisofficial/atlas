import { BrowserActionError, createGuard, destroyedOf } from './browser-action-page.js'
import { addSendingKey, removeSendingKey } from './browser-action-input.js'
import { sendCdp } from './browser-cdp.js'
import { focusedInputSessionOf } from './browser-cdp-input.js'

const MODIFIERS = Object.freeze({
  Shift: { bits: 8, electron: 'shift' },
  Control: { bits: 2, electron: 'control' },
  Alt: { bits: 1, electron: 'alt' },
  Meta: { bits: 4, electron: 'meta' },
})

const NAMED = Object.freeze({
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, electron: 'Enter', text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9, electron: 'Tab' },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8, electron: 'Backspace' },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27, electron: 'Escape' },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46, electron: 'Delete' },
  Space: { key: ' ', code: 'Space', keyCode: 32, electron: 'Space', text: ' ' },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38, electron: 'Up' },
  Up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38, electron: 'Up' },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, electron: 'Down' },
  Down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, electron: 'Down' },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37, electron: 'Left' },
  Left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37, electron: 'Left' },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, electron: 'Right' },
  Right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, electron: 'Right' },
  Home: { key: 'Home', code: 'Home', keyCode: 36, electron: 'Home' },
  End: { key: 'End', code: 'End', keyCode: 35, electron: 'End' },
  PageUp: { key: 'PageUp', code: 'PageUp', keyCode: 33, electron: 'PageUp' },
  PageDown: { key: 'PageDown', code: 'PageDown', keyCode: 34, electron: 'PageDown' },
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
  electron: char,
  text: char,
})

const baseOf = (name) => {
  if (name === ' ') return NAMED.Space
  if (Object.hasOwn(NAMED, name)) return NAMED[name]
  const fn = FUNCTION_KEY.exec(name)
  if (fn !== null) {
    const keyCode = 111 + Number(fn[1])
    return { key: name, code: name, keyCode, electron: name }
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
  if (!modifiers.every((part) => Object.hasOwn(MODIFIERS, part))) return undefined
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

const electronModifiersOf = (modifiers) => modifiers.map((part) => MODIFIERS[part].electron)

const sendMainChord = async ({ webContents, chord, modifiers, text, guard }) => {
  const electron = electronModifiersOf(modifiers)
  const extra = electron.length === 0 ? {} : { modifiers: electron }
  addSendingKey(webContents)
  try {
    webContents.sendInputEvent({ type: 'keyDown', keyCode: chord.base.electron, ...extra })
    try {
      if (text !== undefined) {
        guard.check()
        webContents.sendInputEvent({ type: 'char', keyCode: text, ...extra })
      }
    } finally {
      if (!destroyedOf(webContents))
        webContents.sendInputEvent({ type: 'keyUp', keyCode: chord.base.electron, ...extra })
    }
  } finally {
    removeSendingKey(webContents)
  }
}

const sendSessionChord = async ({ webContents, sessionId, chord, modifiers, text, commands }) => {
  const bits = modifiers.reduce((total, part) => total + MODIFIERS[part].bits, 0)
  const params = {
    key: chord.base.key,
    code: chord.base.code,
    windowsVirtualKeyCode: chord.base.keyCode,
    nativeVirtualKeyCode: chord.base.keyCode,
    modifiers: bits,
  }
  await sendCdp({
    webContents,
    method: 'Input.dispatchKeyEvent',
    params: {
      ...params,
      type: 'keyDown',
      ...(text === undefined ? {} : { text }),
      ...(commands === undefined ? {} : { commands }),
    },
    sessionId,
  })
  await sendCdp({
    webContents,
    method: 'Input.dispatchKeyEvent',
    params: { ...params, type: 'keyUp' },
    sessionId,
  })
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
    if (sessionId === undefined) webContents.focus?.()
    guard.check()
    if (commands !== undefined)
      await sendSessionChord({ webContents, sessionId, chord, modifiers, text, commands })
    else if (sessionId === undefined)
      await sendMainChord({ webContents, chord, modifiers, text, guard })
    else await sendSessionChord({ webContents, sessionId, chord, modifiers, text })
    return `Pressed ${key}`
  } finally {
    guard.release()
  }
}
