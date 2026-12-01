import { describe, expect, it } from 'bun:test'

import { typingCommandOf } from '../e2e/input-commands.js'

describe('native OS typing commands', () => {
  it('paces distinct macOS key commands without dropping repeated letters', () => {
    expect(typingCommandOf({ platform: 'darwin', text: 'hello' })).toEqual({
      command: 'cliclick',
      args: ['-w', '100', 't:h', 't:e', 't:l', 't:l', 't:o'],
    })
  })

  it('keeps Linux typing paced through xdotool', () => {
    expect(typingCommandOf({ platform: 'linux', text: 'hello' })).toEqual({
      command: 'xdotool',
      args: ['type', '--delay', '25', 'hello'],
    })
  })
})
