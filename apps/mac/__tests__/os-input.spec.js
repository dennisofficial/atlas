import { describe, expect, it } from 'bun:test'

import { typingCommandOf } from '../e2e/input-commands.js'

describe('native OS typing commands', () => {
  it('uses physical macOS key events rather than Unicode text injection', () => {
    expect(
      typingCommandOf({ platform: 'darwin', text: 'hello', keyboardTool: '/tmp/native-keys' }),
    ).toEqual({
      command: '/tmp/native-keys',
      args: ['hello'],
    })
  })

  it('fails clearly if the native keyboard helper was not built', () => {
    expect(() => typingCommandOf({ platform: 'darwin', text: 'hello' })).toThrow('not built')
  })

  it('keeps Linux typing paced through xdotool', () => {
    expect(typingCommandOf({ platform: 'linux', text: 'hello' })).toEqual({
      command: 'xdotool',
      args: ['type', '--delay', '25', 'hello'],
    })
  })
})
