import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EColorScheme } from '../../tokens'

GlobalRegistrator.register()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const { colorSchemeOf, useColorScheme } = await import('../use-color-scheme')

let root: { unmount: () => void } | null = null

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.classList.remove('light')
  document.body.innerHTML = ''
})

describe('colorSchemeOf', () => {
  it('reads an unmarked element as dark, the default scheme', () => {
    expect(colorSchemeOf(document.createElement('div'))).toBe(EColorScheme.Dark)
  })

  it('reads each light marker as light', () => {
    for (const theme of ['light', 'day']) {
      const element = document.createElement('div')
      element.dataset.theme = theme
      expect(colorSchemeOf(element)).toBe(EColorScheme.Light)
    }
    const classed = document.createElement('div')
    classed.classList.add('light')
    expect(colorSchemeOf(classed)).toBe(EColorScheme.Light)
  })
})

describe('useColorScheme', () => {
  it('follows the root element when the theme changes', async () => {
    const seen: EColorScheme[] = []
    const Probe = () => {
      seen.push(useColorScheme())
      return null
    }
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    const created = createRoot(container)
    root = created
    await act(async () => created.render(<Probe />))
    expect(seen.at(-1)).toBe(EColorScheme.Dark)

    await act(async () => {
      document.documentElement.dataset.theme = 'light'
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(seen.at(-1)).toBe(EColorScheme.Light)

    await act(async () => {
      document.documentElement.removeAttribute('data-theme')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(seen.at(-1)).toBe(EColorScheme.Dark)
  })
})
