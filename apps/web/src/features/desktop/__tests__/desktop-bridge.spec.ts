import { describe, expect, it } from 'bun:test'

import { watchDesktopBridge } from '../desktop-bridge'
import { isolatedBridge } from './isolated-bridge.fixture'

const EVENT = 'onBrowserOpen'

describe('watchDesktopBridge', () => {
  it('registers with the preload once, however often callers come and go', () => {
    const shell = isolatedBridge(['BrowserOpen'])
    const seen: string[] = []
    const watchAs = (name: string) =>
      watchDesktopBridge({
        bridge: shell.bridge,
        event: EVENT,
        onReport: () => void seen.push(name),
      })

    watchAs('first')()
    watchAs('second')()
    const stop = watchAs('third')
    shell.emit('BrowserOpen', {})
    stop()
    shell.emit('BrowserOpen', {})

    expect(shell.registered('BrowserOpen')).toBe(1)
    expect(seen).toEqual(['third'])
  })

  it('hands one report to every listener that still watches', () => {
    const shell = isolatedBridge(['BrowserOpen'])
    const seen: string[] = []
    for (const name of ['a', 'b'])
      watchDesktopBridge({
        bridge: shell.bridge,
        event: EVENT,
        onReport: () => void seen.push(name),
      })

    shell.emit('BrowserOpen', {})

    expect(seen).toEqual(['a', 'b'])
  })

  it('tells the app whether a listener accepted the report', () => {
    const shell = isolatedBridge(['Navigate'])
    const stop = watchDesktopBridge({
      bridge: shell.bridge,
      event: 'onNavigate',
      onReport: (path) => path === '/settings',
    })

    expect(shell.emit('Navigate', '/settings')).toEqual([true])
    expect(shell.emit('Navigate', 'https://evil.example')).toEqual([false])
    stop()
    expect(shell.emit('Navigate', '/settings')).toEqual([false])
  })

  it('does nothing without a bridge or for an event the app does not send', () => {
    for (const bridge of [null, {}])
      expect(() =>
        watchDesktopBridge({ bridge, event: EVENT, onReport: () => undefined })(),
      ).not.toThrow()
  })
})
