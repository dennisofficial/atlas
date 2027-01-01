import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { EMergePolicy, FACTORY_MERGE_POLICY_SETTING } from '@dltech/atlas-core'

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

const mountSection = async (values: ReadonlyMap<string, string>): Promise<HTMLElement> => {
  const { createRoot } = await import('react-dom/client')
  const { FactorySettingsSection } = await import('../factory-settings-section')
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root?.render(
      <FactorySettingsSection values={values} save={async () => {}} run={async () => true} />,
    ),
  )
  return container
}

const chosenIn = (host: HTMLElement): string =>
  host.querySelector('[aria-label="Merge policy for new factories"]')?.textContent ?? ''

describe('FactorySettingsSection', () => {
  it('starts at "I’ll merge" when nothing is saved', async () => {
    const host = await mountSection(new Map())

    expect(chosenIn(host)).toContain('I’ll merge')
  })

  it('shows the saved policy', async () => {
    const host = await mountSection(
      new Map([[FACTORY_MERGE_POLICY_SETTING, EMergePolicy.WhenGreen]]),
    )

    expect(chosenIn(host)).toContain('Auto-merge after checks')
  })
})
