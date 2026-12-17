import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import type { ProfileAction, ProfileControls, ProfileSnapshot } from '../../profile-types'

export const controlsOf = (
  over: Partial<ProfileSnapshot> = {},
  actions: ProfileAction[] = [],
): ProfileControls => ({
  profiles: [{ id: 'default', name: 'Default' }],
  profileId: 'default',
  scopeName: 'Default',
  bookmarks: [],
  history: [],
  downloads: [],
  permissions: [],
  busy: false,
  act: async (action) => {
    actions.push(action)
    return true
  },
  ...over,
})

export const mount = async (element: ReactElement) => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(element))
  return { host, root }
}

export const unmount = async (root: Root) => {
  await act(async () => root.unmount())
}

export const click = async (element: Element | null | undefined) => {
  await act(async () => {
    if (element instanceof HTMLElement) element.click()
  })
}

export const byLabel = (host: HTMLElement, label: string): HTMLElement | null =>
  host.querySelector(`[aria-label="${label}"]`)

export const byText = (host: HTMLElement, text: string): HTMLElement | undefined =>
  [...host.querySelectorAll('button')].find((button) => (button.textContent ?? '').includes(text))

export const typeInto = async (input: HTMLInputElement | null, value: string) => {
  if (input === null) return
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
