import { z } from 'zod'

export enum EBrowserAction {
  Tabs = 'tabs',
  Open = 'open',
  Snapshot = 'snapshot',
  Inspect = 'inspect',
  Read = 'read',
  Screenshot = 'screenshot',
  Navigate = 'navigate',
  Click = 'click',
  Hover = 'hover',
  Fill = 'fill',
  Type = 'type',
  Select = 'select',
  Press = 'press',
  Scroll = 'scroll',
  Back = 'back',
  Forward = 'forward',
  Reload = 'reload',
  Close = 'close',
  Wait = 'wait',
  Eval = 'eval',
  Console = 'console',
  Network = 'network',
  Dialog = 'dialog',
  Upload = 'upload',
  Drag = 'drag',
  Batch = 'batch',
  CopySignIns = 'copySignIns',
  ApplySignIns = 'applySignIns',
}

export enum EBrowserPlace {
  Mac = 'mac',
  Sandbox = 'sandbox',
}

export enum EMouseButton {
  Left = 'left',
  Right = 'right',
  Middle = 'middle',
}

export const tabId = z.string().min(1)
export const coordinate = z.number().nonnegative()
export const delta = z.int32()
export const ref = z
  .string()
  .regex(/^@?e\d+$/, 'Use a ref from the snapshot, such as e3.')
  .overwrite((value) => value.replace(/^@/, ''))

const NAMED_KEYS = new Set([
  'Enter',
  'Tab',
  'Backspace',
  'Escape',
  'Delete',
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Up',
  'Down',
  'Left',
  'Right',
  'Home',
  'End',
  'PageUp',
  'PageDown',
])
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta'])
const PRINTABLE = /^[\x20-\x7e]$/
const FUNCTION_KEY = /^F([1-9]|1[0-2])$/
const isKeyName = (name: string): boolean =>
  NAMED_KEYS.has(name) || FUNCTION_KEY.test(name) || PRINTABLE.test(name)

export const isPressKey = (key: string): boolean => {
  if (key.length === 1) return PRINTABLE.test(key)
  const parts = key.split('+')
  const base = parts.at(-1)
  if (base === undefined || !isKeyName(base)) return false
  return parts.slice(0, -1).every((part) => MODIFIERS.has(part))
}
