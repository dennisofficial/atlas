import { useSyncExternalStore } from 'react'

import { LIGHT_SELECTORS } from '../tokens/css'
import { EColorScheme } from '../tokens/semantic'

const LIGHT_SELECTOR = LIGHT_SELECTORS.join(', ')

export const colorSchemeOf = (element: Element): EColorScheme =>
  element.matches(LIGHT_SELECTOR) ? EColorScheme.Light : EColorScheme.Dark

const subscribe = (handleChange: () => void): (() => void) => {
  const observer = new MutationObserver(handleChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  })
  return () => observer.disconnect()
}

const readScheme = (): EColorScheme => colorSchemeOf(document.documentElement)

const readServerScheme = (): EColorScheme => EColorScheme.Dark

export function useColorScheme(): EColorScheme {
  return useSyncExternalStore(subscribe, readScheme, readServerScheme)
}
