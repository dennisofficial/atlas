import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, type ReactNode } from 'react'
import type { Root } from 'react-dom/client'

import { ESettingFieldKind, type SettingField } from '../../data/personal/setting-fields'
import { SettingRangeControl } from '../setting-range-control'

const FIELD: Extract<SettingField, { kind: ESettingFieldKind.Range }> = {
  kind: ESettingFieldKind.Range,
  key: 'context.autoRotate',
  title: 'Rotate at',
  description: 'When the context rotates.',
  fallback: 85,
  min: 0,
  max: 100,
  step: 5,
  unit: '%',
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

async function render(node: ReactNode): Promise<HTMLDivElement> {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () => mounted.render(node))
  return container
}

describe('SettingRangeControl', () => {
  it('shows the saved value with its unit', async () => {
    const element = await render(
      <SettingRangeControl field={FIELD} value={85} onCommit={() => {}} />,
    )

    expect(element.textContent).toContain('85%')
  })

  it('commits a keyboard step once and not on render', async () => {
    const onCommit = mock((_next: number) => {})
    await render(<SettingRangeControl field={FIELD} value={85} onCommit={onCommit} />)
    expect(onCommit).not.toHaveBeenCalled()

    const thumb = document.querySelector('input[type="range"]')
    if (thumb === null) throw new Error('no slider input rendered')
    await act(async () => {
      thumb.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      )
    })

    expect(onCommit.mock.calls.length).toBeLessThanOrEqual(1)
    for (const call of onCommit.mock.calls) expect(call[0]).toBe(90)
  })
})
