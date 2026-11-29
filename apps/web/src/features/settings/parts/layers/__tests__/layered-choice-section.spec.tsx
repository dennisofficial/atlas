import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import {
  EValueSourceState,
  type IValueSource,
  type IValueSourceRow,
} from '@dltech/atlas-client/settings'
import { EConfigLayer } from '@dltech/atlas-core'

import { LayeredChoiceSection } from '../layered-choice-section'

const OPTIONS = [
  { value: '20', label: '20 GB', detail: '20 GB' },
  { value: '40', label: '40 GB', detail: '40 GB' },
]

const row = (patch: Partial<IValueSourceRow>): IValueSourceRow => ({
  layer: EConfigLayer.Personal,
  name: 'Personal',
  valueLabel: '20 GB',
  href: '/settings/sandbox',
  isWinner: true,
  isCurrent: false,
  ...patch,
})

const INHERITED: IValueSource = {
  state: EValueSourceState.Inherited,
  label: 'From Personal',
  detail: 'Inherited, not set for atlas',
  valueLabel: '20 GB',
  chain: [row({}), row({ layer: EConfigLayer.Project, name: 'atlas', isCurrent: true })],
}

const SET: IValueSource = {
  state: EValueSourceState.Set,
  label: 'Set here',
  detail: 'Overrides Personal (20 GB)',
  valueLabel: '40 GB',
  chain: INHERITED.chain,
}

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

const mount = async (props: {
  savedKey: string | null
  source: IValueSource
  onSave: (key: string | null) => Promise<unknown>
}): Promise<HTMLDivElement> => {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () =>
    mounted.render(
      <LayeredChoiceSection
        title="Sandbox disk"
        description="Disk size"
        controlLabel="Sandbox disk"
        controlId="sandbox-disk"
        options={OPTIONS}
        inheritedKey="20"
        {...props}
      />,
    ),
  )
  return container
}

const buttonNamed = (name: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)

const click = async (element: Element | undefined): Promise<void> => {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

describe('LayeredChoiceSection', () => {
  it('shows an inherited value dimmed with its source label and an Override button', async () => {
    await mount({ savedKey: null, source: INHERITED, onSave: async () => undefined })
    expect(document.body.textContent).toContain('From Personal')
    expect(document.body.textContent).toContain('Inherited, not set for atlas')
    expect(buttonNamed('Override')).toBeDefined()
    expect(buttonNamed('Reset')).toBeUndefined()
    expect(document.querySelector('[role="combobox"]')).toBeNull()
  })

  it('opens an editor seeded with the inherited value on Override and saves it', async () => {
    const onSave = mock(async (_key: string | null) => undefined)
    await mount({ savedKey: null, source: INHERITED, onSave })
    await click(buttonNamed('Override'))
    expect(document.querySelector('[role="combobox"]')?.textContent).toContain('20 GB')
    await click(buttonNamed('Save'))
    expect(onSave).toHaveBeenCalledWith('20')
  })

  it('goes back to the inherited value on Cancel without saving', async () => {
    const onSave = mock(async (_key: string | null) => undefined)
    await mount({ savedKey: null, source: INHERITED, onSave })
    await click(buttonNamed('Override'))
    await click(buttonNamed('Cancel'))
    expect(buttonNamed('Override')).toBeDefined()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('clears this scope value on Reset', async () => {
    const onSave = mock(async (_key: string | null) => undefined)
    await mount({ savedKey: '40', source: SET, onSave })
    expect(document.body.textContent).toContain('Set here')
    expect(document.body.textContent).toContain('Overrides Personal (20 GB)')
    await click(buttonNamed('Reset'))
    expect(onSave).toHaveBeenCalledWith(null)
  })
})
