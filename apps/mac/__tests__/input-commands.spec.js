import { describe, expect, it } from 'bun:test'

import {
  chordCommandOf,
  frontmostCommandOf,
  mouseButtonCommandOf,
  pressCommandOf,
  typingCommandOf,
} from '../e2e/input-commands.js'

describe('native OS frontmost application', () => {
  it('asks the native helper for the frontmost process', () => {
    expect(frontmostCommandOf({ keyboardTool: '/tmp/native-keys' })).toEqual({
      command: '/tmp/native-keys',
      args: ['--frontmost'],
    })
  })

  it('fails clearly if the native helper was not built', () => {
    expect(() => frontmostCommandOf({})).toThrow('not built')
  })
})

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

  it('posts physical macOS Return through the native keyboard helper', () => {
    expect(
      pressCommandOf({ platform: 'darwin', key: 'Return', keyboardTool: '/tmp/native-keys' }),
    ).toEqual({ command: '/tmp/native-keys', args: ['--key', 'Return'] })
    expect(
      pressCommandOf({ platform: 'darwin', key: 'Enter', keyboardTool: '/tmp/native-keys' }),
    ).toEqual({ command: '/tmp/native-keys', args: ['--key', 'Return'] })
  })

  it('fails clearly if the native helper was not built for Return', () => {
    expect(() => pressCommandOf({ platform: 'darwin', key: 'Return' })).toThrow('not built')
  })

  it('posts physical macOS Escape through the native keyboard helper', () => {
    expect(
      pressCommandOf({ platform: 'darwin', key: 'Escape', keyboardTool: '/tmp/native-keys' }),
    ).toEqual({
      command: '/tmp/native-keys',
      args: ['--key', 'Escape'],
    })
  })

  it('fails clearly if the native helper was not built for Escape', () => {
    expect(() => pressCommandOf({ platform: 'darwin', key: 'Escape' })).toThrow('not built')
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

describe('native OS mouse side buttons', () => {
  it('posts a physical macOS Back button through the native helper', () => {
    expect(
      mouseButtonCommandOf({
        platform: 'darwin',
        button: 'back',
        x: 120,
        y: 240,
        keyboardTool: '/tmp/nk',
      }),
    ).toEqual({ command: '/tmp/nk', args: ['--mouse-button', 'back', '120', '240'] })
  })

  it('posts a physical macOS Forward button through the native helper', () => {
    expect(
      mouseButtonCommandOf({
        platform: 'darwin',
        button: 'forward',
        x: 12,
        y: 34,
        keyboardTool: '/tmp/nk',
      }),
    ).toEqual({ command: '/tmp/nk', args: ['--mouse-button', 'forward', '12', '34'] })
  })

  it('fails clearly if the native helper was not built for a mouse button', () => {
    expect(() => mouseButtonCommandOf({ platform: 'darwin', button: 'back', x: 1, y: 2 })).toThrow(
      'not built',
    )
  })

  it('clicks X11 button 8 for Back and 9 for Forward on Linux', () => {
    expect(mouseButtonCommandOf({ platform: 'linux', button: 'back', x: 120, y: 240 })).toEqual({
      command: 'xdotool',
      args: ['mousemove', '120', '240', 'click', '8'],
    })
    expect(mouseButtonCommandOf({ platform: 'linux', button: 'forward', x: 1, y: 2 })).toEqual({
      command: 'xdotool',
      args: ['mousemove', '1', '2', 'click', '9'],
    })
  })

  it('rejects an unknown mouse button', () => {
    expect(() => mouseButtonCommandOf({ platform: 'linux', button: 'middle', x: 1, y: 2 })).toThrow(
      'Unsupported physical mouse button',
    )
  })
})

describe('native OS chords', () => {
  it('routes a Command chord through the native keyboard helper', () => {
    expect(
      chordCommandOf({ platform: 'darwin', key: 'w', keyboardTool: '/tmp/native-keys' }),
    ).toEqual({
      command: '/tmp/native-keys',
      args: ['--chord', 'Command+W'],
    })
  })

  it('adds Shift and Alt to the Command chord', () => {
    expect(
      chordCommandOf({
        platform: 'darwin',
        key: ']',
        shift: true,
        keyboardTool: '/tmp/native-keys',
      }),
    ).toEqual({ command: '/tmp/native-keys', args: ['--chord', 'Command+Shift+]'] })
    expect(
      chordCommandOf({ platform: 'darwin', key: 'ArrowLeft', alt: true, keyboardTool: '/tmp/nk' }),
    ).toEqual({ command: '/tmp/nk', args: ['--chord', 'Command+Alt+ArrowLeft'] })
  })

  it('uses Control for an explicit Ctrl+Tab', () => {
    expect(
      chordCommandOf({ platform: 'darwin', key: 'Tab', control: true, keyboardTool: '/tmp/nk' }),
    ).toEqual({ command: '/tmp/nk', args: ['--chord', 'Control+Tab'] })
    expect(
      chordCommandOf({
        platform: 'darwin',
        key: 'Tab',
        control: true,
        shift: true,
        keyboardTool: '/tmp/nk',
      }),
    ).toEqual({ command: '/tmp/nk', args: ['--chord', 'Control+Shift+Tab'] })
  })

  it('maps Return and plus to helper tokens', () => {
    expect(chordCommandOf({ platform: 'darwin', key: 'Return', keyboardTool: '/tmp/nk' })).toEqual({
      command: '/tmp/nk',
      args: ['--chord', 'Command+Return'],
    })
    expect(chordCommandOf({ platform: 'darwin', key: 'plus', keyboardTool: '/tmp/nk' })).toEqual({
      command: '/tmp/nk',
      args: ['--chord', 'Command+Plus'],
    })
  })

  it('fails clearly if the native helper was not built for a chord', () => {
    expect(() => chordCommandOf({ platform: 'darwin', key: 'w' })).toThrow('not built')
  })

  it('routes Linux chords through xdotool with the Control primary', () => {
    expect(chordCommandOf({ platform: 'linux', key: 'w' })).toEqual({
      command: 'xdotool',
      args: ['key', 'ctrl+w'],
    })
    expect(chordCommandOf({ platform: 'linux', key: ']', shift: true })).toEqual({
      command: 'xdotool',
      args: ['key', 'ctrl+shift+bracketright'],
    })
  })

  it('maps Linux arrows and Return for chords', () => {
    expect(chordCommandOf({ platform: 'linux', key: 'ArrowDown', alt: true })).toEqual({
      command: 'xdotool',
      args: ['key', 'ctrl+alt+Down'],
    })
    expect(chordCommandOf({ platform: 'linux', key: 'Return' })).toEqual({
      command: 'xdotool',
      args: ['key', 'ctrl+Return'],
    })
  })
})
