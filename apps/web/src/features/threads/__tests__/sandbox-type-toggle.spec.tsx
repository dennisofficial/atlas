import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { ESandboxType } from '@dltech/atlas-core'
import {
  SANDBOX_TYPE_DEFAULT_HINT,
  SANDBOX_TYPE_DEFAULT_LABEL,
  sandboxTypeHintOf,
} from '@dltech/atlas-client/settings'

import { SandboxTypeToggle } from '../sandbox-type-toggle'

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

const mount = async (type: ESandboxType | undefined, onToggle: () => void = () => undefined) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () => mounted.render(<SandboxTypeToggle type={type} onToggle={onToggle} />))
}

const toggleOf = (): HTMLButtonElement | null =>
  document.querySelector('[data-slot="sandbox-type"]')

describe('SandboxTypeToggle', () => {
  it('shows a VM session unpressed', async () => {
    await mount(ESandboxType.Vm)
    const toggle = toggleOf()
    expect(toggle?.getAttribute('aria-pressed')).toBe('false')
    expect(toggle?.getAttribute('aria-label')).toBe(sandboxTypeHintOf(ESandboxType.Vm))
    expect(toggle?.textContent).toContain('VM')
  })

  it('shows a performance session pressed', async () => {
    await mount(ESandboxType.Performance)
    const toggle = toggleOf()
    expect(toggle?.getAttribute('aria-pressed')).toBe('true')
    expect(toggle?.getAttribute('aria-label')).toBe(sandboxTypeHintOf(ESandboxType.Performance))
    expect(toggle?.textContent).toContain('Performance')
  })

  it('shows an unresolved default as off with a project default hint', async () => {
    await mount(undefined)
    const toggle = toggleOf()
    expect(toggle?.getAttribute('aria-pressed')).toBe('false')
    expect(toggle?.getAttribute('aria-label')).toBe(SANDBOX_TYPE_DEFAULT_HINT)
    expect(toggle?.textContent).toContain(SANDBOX_TYPE_DEFAULT_LABEL)
  })

  it('toggles on click', async () => {
    const onToggle = mock(() => undefined)
    await mount(ESandboxType.Vm, onToggle)
    await act(async () => {
      toggleOf()?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
})
