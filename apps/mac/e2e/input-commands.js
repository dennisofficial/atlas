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
  return { command: 'cliclick', args: [`kp:${key === 'Escape' ? 'esc' : key}`] }
}
