function nativeKeyboardToolOf({ keyboardTool }) {
  if (typeof keyboardTool !== 'string' || keyboardTool === '') {
    throw new Error('The macOS physical keyboard test helper was not built')
  }
  return keyboardTool
}

export function typingCommandOf({ platform, text, keyboardTool }) {
  if (platform !== 'darwin') {
    return { command: 'xdotool', args: ['type', '--delay', '25', text] }
  }
  return { command: nativeKeyboardToolOf({ keyboardTool }), args: [text] }
}

export function pressCommandOf({ platform, key, keyboardTool }) {
  if (platform !== 'darwin') {
    return { command: 'xdotool', args: ['key', key] }
  }
  if (key === 'Down') {
    return { command: nativeKeyboardToolOf({ keyboardTool }), args: ['--key', 'ArrowDown'] }
  }
  if (key === 'Return' || key === 'Enter') {
    return { command: nativeKeyboardToolOf({ keyboardTool }), args: ['--key', 'Return'] }
  }
  if (key === 'Escape') {
    return { command: nativeKeyboardToolOf({ keyboardTool }), args: ['--key', 'Escape'] }
  }
  return { command: 'cliclick', args: [`kp:${key}`] }
}

const DARWIN_TOKENS = {
  '[': '[',
  ']': ']',
  plus: 'Plus',
  minus: 'Minus',
  '=': 'Plus',
  '-': 'Minus',
  Tab: 'Tab',
  Return: 'Return',
  Enter: 'Return',
  Escape: 'Escape',
  ArrowDown: 'ArrowDown',
  ArrowUp: 'ArrowUp',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
}

const LINUX_TOKENS = {
  '[': 'bracketleft',
  ']': 'bracketright',
  plus: 'plus',
  minus: 'minus',
  '=': 'plus',
  '-': 'minus',
  Tab: 'Tab',
  Return: 'Return',
  Enter: 'Return',
  Escape: 'Escape',
  ArrowDown: 'Down',
  ArrowUp: 'Up',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
}

const normalizeKey = (key) => {
  if (key === '+') return 'plus'
  if (key === 'Left') return 'ArrowLeft'
  if (key === 'Right') return 'ArrowRight'
  if (key === 'Up') return 'ArrowUp'
  if (key === 'Down') return 'ArrowDown'
  return key
}

export function frontmostCommandOf({ keyboardTool }) {
  return { command: nativeKeyboardToolOf({ keyboardTool }), args: ['--frontmost'] }
}

export function mouseButtonCommandOf({ platform, button, x, y, keyboardTool }) {
  const name = button === 'back' ? 'back' : button === 'forward' ? 'forward' : undefined
  if (name === undefined) throw new Error(`Unsupported physical mouse button: ${button}`)
  if (platform === 'darwin') {
    return {
      command: nativeKeyboardToolOf({ keyboardTool }),
      args: ['--mouse-button', name, String(x), String(y)],
    }
  }
  return {
    command: 'xdotool',
    args: ['mousemove', String(x), String(y), 'click', name === 'back' ? '8' : '9'],
  }
}

export function chordCommandOf({
  platform,
  key,
  shift = false,
  alt = false,
  control = false,
  keyboardTool,
}) {
  const name = normalizeKey(key)
  if (platform === 'darwin') {
    const primary = control ? 'Control' : 'Command'
    const modifiers = [primary, ...(shift ? ['Shift'] : []), ...(alt ? ['Alt'] : [])]
    const token = DARWIN_TOKENS[name] ?? name.toUpperCase()
    return {
      command: nativeKeyboardToolOf({ keyboardTool }),
      args: ['--chord', [...modifiers, token].join('+')],
    }
  }
  const modifiers = ['ctrl', ...(shift ? ['shift'] : []), ...(alt ? ['alt'] : [])]
  const token = LINUX_TOKENS[name] ?? name.toLowerCase()
  return { command: 'xdotool', args: ['key', [...modifiers, token].join('+')] }
}
