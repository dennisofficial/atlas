import { describe, expect, it } from 'bun:test'

import { pressCommandOf, typingCommandOf } from '../e2e/input-commands.js'

describe('native OS key presses', () => {
  it('posts physical macOS ArrowDown through the native keyboard helper', () => {
    expect(
      pressCommandOf({ platform: 'darwin', key: 'Down', keyboardTool: '/tmp/native-keys' }),
    ).toEqual({
      command: '/tmp/native-keys',
      args: ['--key', 'ArrowDown'],
    })
  })

  it('fails clearly if the native keyboard helper was not built', () => {
    expect(() => pressCommandOf({ platform: 'darwin', key: 'Down' })).toThrow('not built')
    expect(() => pressCommandOf({ platform: 'darwin', key: 'Down', keyboardTool: '' })).toThrow(
      'not built',
    )
  })

  it('keeps macOS Escape on cliclick', () => {
    expect(pressCommandOf({ platform: 'darwin', key: 'Escape' })).toEqual({
      command: 'cliclick',
      args: ['kp:esc'],
    })
  })

  it('keeps other macOS keys on cliclick', () => {
    expect(pressCommandOf({ platform: 'darwin', key: 'Tab' })).toEqual({
      command: 'cliclick',
      args: ['kp:Tab'],
    })
  })

  it('presses Down through xdotool on Linux', () => {
    expect(pressCommandOf({ platform: 'linux', key: 'Down' })).toEqual({
      command: 'xdotool',
      args: ['key', 'Down'],
    })
  })

  it('presses Escape through xdotool on Linux', () => {
    expect(pressCommandOf({ platform: 'linux', key: 'Escape' })).toEqual({
      command: 'xdotool',
      args: ['key', 'Escape'],
    })
  })

  it('passes other Linux keys through unchanged', () => {
    expect(pressCommandOf({ platform: 'linux', key: 'Return' })).toEqual({
      command: 'xdotool',
      args: ['key', 'Return'],
    })
  })
})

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
