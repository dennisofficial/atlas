export function typingCommandOf({ platform, text, keyboardTool }) {
  if (platform !== 'darwin') {
    return { command: 'xdotool', args: ['type', '--delay', '25', text] }
  }
  if (typeof keyboardTool !== 'string' || keyboardTool === '') {
    throw new Error('The macOS physical keyboard test helper was not built')
  }
  return { command: keyboardTool, args: [text] }
}
