import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { EChoiceControl } from '../../layout/choice-control'
import { SandboxChoiceSection } from '../sandbox-choice-section'

const OPTIONS = [
  { value: '2x4', label: '2 vCPU', detail: '4 GB RAM' },
  { value: '4x8', label: '4 vCPU', detail: '8 GB RAM' },
]

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  document.body.innerHTML = ''
})

const mount = async (onSave: (key: string) => Promise<unknown>): Promise<void> => {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () =>
    mounted.render(
      <SandboxChoiceSection
        title="Size"
        description="The machine"
        controlLabel="Sandbox size"
        kind={EChoiceControl.Tiles}
        options={OPTIONS}
        value="2x4"
        badge="Default for every project"
        onSave={onSave}
      />,
    ),
  )
}

const tile = (text: string): Element | undefined =>
  [...document.querySelectorAll('[role="radio"]')].find((radio) =>
    radio.textContent?.includes(text),
  )

const click = async (element: Element | undefined): Promise<void> => {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

describe('SandboxChoiceSection', () => {
  it('shows one tile per option with the saved one selected and no Save button', async () => {
    await mount(async () => undefined)
    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(2)
    expect(tile('2 vCPU')?.getAttribute('aria-checked')).toBe('true')
    expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Save')).toBe(
      false,
    )
  })

  it('saves the chosen tile at once and says Saved', async () => {
    const onSave = mock(async (_key: string) => undefined)
    await mount(onSave)
    await click(tile('4 vCPU'))
    expect(onSave).toHaveBeenCalledWith('4x8')
    expect(document.body.textContent).toContain('Saved')
  })

  it('shows the failure and keeps the saved tile selected', async () => {
    await mount(async () => {
      throw new Error('API 400')
    })
    await click(tile('4 vCPU'))
    expect(document.body.textContent).toContain('API 400')
    expect(tile('2 vCPU')?.getAttribute('aria-checked')).toBe('true')
  })
})
