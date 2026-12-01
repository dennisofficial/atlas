export function typingCommandOf({ platform, text }) {
  if (platform !== 'darwin') {
    return { command: 'xdotool', args: ['type', '--delay', '25', text] }
  }
  return {
    command: 'cliclick',
    args: ['-w', '100', ...Array.from(text, (character) => `t:${character}`)],
  }
}
