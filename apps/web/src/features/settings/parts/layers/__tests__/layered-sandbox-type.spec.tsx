import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { ESandboxType } from '@dltech/atlas-core'
import {
  ESettingsScopeKind,
  SANDBOX_TYPE_SETTING_KEY,
  SANDBOX_TYPE_TITLE,
} from '@dltech/atlas-client/settings'
import { EConfigLayer, encodeSettingValue, type LayeredSettingLayer } from '@dltech/atlas-wire/web'

import { LayeredSandboxSections } from '../layered-sandbox-sections'

const values = (entries: [string, string][]) =>
  entries.map(([key, value]) => ({ key, value: encodeSettingValue(value), overriddenBy: null }))

const LAYERS: readonly LayeredSettingLayer[] = [
  {
    layer: EConfigLayer.Personal,
    owner: { id: null, name: 'Personal' },
    values: values([[SANDBOX_TYPE_SETTING_KEY, ESandboxType.Performance]]),
  },
  {
    layer: EConfigLayer.Project,
    owner: { id: 'proj-1', name: 'atlas' },
    values: [],
  },
]

const OWN = {
  layer: EConfigLayer.Project,
  name: 'atlas',
  scope: { kind: ESettingsScopeKind.Project, projectId: 'proj-1' } as const,
  size: null,
  diskGb: null,
}

let root: Root | null = null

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
  document.body.innerHTML = ''
})

const mount = async (
  layers: readonly LayeredSettingLayer[],
  onSaveType: (type: ESandboxType | null) => Promise<unknown>,
) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () =>
    mounted.render(
      <LayeredSandboxSections
        layers={layers}
        own={OWN}
        onSaveSize={async () => undefined}
        onSaveDisk={async () => undefined}
        onSaveType={onSaveType}
      />,
    ),
  )
}

const typeRegionOf = (): Element | undefined =>
  [...document.querySelectorAll('[role="region"]')].find((region) =>
    region.textContent?.includes(SANDBOX_TYPE_TITLE),
  )

const click = async (element: Element | null | undefined) => {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const buttonNamed = (name: string): Element | null | undefined =>
  [...(typeRegionOf()?.querySelectorAll('button') ?? [])].find(
    (button) => button.textContent?.trim() === name,
  )

describe('LayeredSandboxSections instance type', () => {
  it('shows the inherited type with its source', async () => {
    await mount(LAYERS, async () => undefined)
    const region = typeRegionOf()
    expect(region?.textContent).toContain('From Personal')
    expect(region?.textContent).toContain('Performance')
    expect(buttonNamed('Override')).toBeDefined()
  })

  it('saves the inherited type at this scope on Override', async () => {
    const onSaveType = mock(async (_type: ESandboxType | null) => undefined)
    await mount(LAYERS, onSaveType)
    await click(buttonNamed('Override'))
    expect(onSaveType).toHaveBeenCalledWith(ESandboxType.Performance)
  })

  it('saves the picked type on change', async () => {
    const onSaveType = mock(async (_type: ESandboxType | null) => undefined)
    await mount(
      [
        LAYERS[0] as LayeredSettingLayer,
        {
          layer: EConfigLayer.Project,
          owner: { id: 'proj-1', name: 'atlas' },
          values: values([[SANDBOX_TYPE_SETTING_KEY, ESandboxType.Performance]]),
        },
      ],
      onSaveType,
    )
    const radios = [...(typeRegionOf()?.querySelectorAll('[role="radio"]') ?? [])]
    await click(radios.find((radio) => radio.textContent?.trim() === 'VM'))
    expect(onSaveType).toHaveBeenCalledWith(ESandboxType.Vm)
  })

  it('clears this scope value on Reset', async () => {
    const onSaveType = mock(async (_type: ESandboxType | null) => undefined)
    await mount(
      [
        LAYERS[0] as LayeredSettingLayer,
        {
          layer: EConfigLayer.Project,
          owner: { id: 'proj-1', name: 'atlas' },
          values: values([[SANDBOX_TYPE_SETTING_KEY, ESandboxType.Vm]]),
        },
      ],
      onSaveType,
    )
    await click(buttonNamed('Reset'))
    expect(onSaveType).toHaveBeenCalledWith(null)
  })
})
