import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, describe, expect, it, mock } from 'bun:test'
import * as realNavigation from 'next/navigation'
import type { ReactElement } from 'react'
import { act } from 'react'

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/settings/models',
  useSearchParams: () => new URLSearchParams(),
}))

registerDom()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const { ModelsEditor } = await import('../models-effort')
const { settingsValuesOf, modelPickerOf, saveNothing, CONNECTED_ACCOUNTS, GPT_5_6 } = await import(
  '../../fixtures/settings-models-story'
)
const { EProviderId } = await import('../../fixtures/settings-agent')

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

let root: { render: (node: ReactElement) => void; unmount: () => void } | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

async function mount(element: ReactElement) {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root?.render(element))
}

const ANTHROPIC_ONLY = [{ provider: EProviderId.Anthropic, status: 'connected' }]

const editorOn = (
  accounts: { provider: string; status: string }[],
  stored: Record<string, string>,
) =>
  mount(
    <ModelsEditor
      values={settingsValuesOf(stored)}
      save={saveNothing}
      picker={modelPickerOf({ accounts, stored })}
    />,
  )

const bodyText = () => document.body.textContent ?? ''

const triggerWarnings = () => [
  ...document.body.querySelectorAll<HTMLElement>('[data-slot="model-trigger"] .text-warning'),
]

const rowTitled = (title: string) =>
  [...document.body.querySelectorAll<HTMLElement>('[data-slot="card-row"]')].find(
    (row) =>
      row.querySelector('[data-slot="model-trigger"]') !== null &&
      (row.textContent ?? '').includes(title),
  )

const click = async (element: Element | null | undefined) => {
  await act(async () => (element as HTMLElement | null)?.click())
}

const openPickerOf = async (title: string) => {
  const row = rowTitled(title)
  await click(row?.querySelector('[data-slot="model-trigger"]'))
  return row
}

describe('ModelsEditor', () => {
  it('renders the grouped skeleton until the picker is ready', async () => {
    await mount(
      <ModelsEditor
        values={settingsValuesOf()}
        save={saveNothing}
        picker={modelPickerOf({ accounts: ANTHROPIC_ONLY, ready: false })}
      />,
    )
    expect(bodyText()).toContain('Model')
    expect(bodyText()).toContain('Built-in sub-agents')
    expect(document.querySelector('[data-slot="model-trigger"]')).toBeNull()
  })

  it('shows the empty state when no model can be offered', async () => {
    await editorOn([], {})
    expect(bodyText()).toContain('Connect a provider to choose a model')
    expect(document.querySelector('[data-slot="model-trigger"]')).toBeNull()
  })

  it('names the stale model and its provider in the alert, and warns on the owning row only', async () => {
    await editorOn(ANTHROPIC_ONLY, { 'model.id': GPT_5_6 })
    const text = bodyText()
    expect(text).toContain("can't run: Codex Plan isn't connected")
    expect(text).toContain('GPT-5.6')
    expect(document.querySelectorAll('[data-slot="model-trigger"]').length).toBeGreaterThan(1)
    expect(triggerWarnings()).toHaveLength(1)
    const triggers = [...document.body.querySelectorAll('[data-slot="model-trigger"]')]
    expect(triggers[0]?.contains(triggerWarnings()[0] ?? null)).toBe(true)
  })

  it('says a stale non-main role runs on the main agent model instead of stopping', async () => {
    await editorOn(ANTHROPIC_ONLY, { 'agents.type.builder': GPT_5_6 })
    const text = bodyText()
    expect(text).toContain("builder is running on the main agent's model")
    expect(text).toContain("Codex Plan isn't connected, so builder uses the main agent's model")
  })

  it('offers no follow control on the advisor, which runs on a default of its own', async () => {
    await editorOn(CONNECTED_ACCOUNTS, {})

    const row = await openPickerOf('Advisor')
    const options = [...document.body.querySelectorAll('[role="option"]')]
    const follow = options.find((option) => option.textContent?.includes('Follow'))

    expect(options.length).toBeGreaterThan(0)
    expect(follow).toBeUndefined()
    expect(row?.textContent ?? '').not.toContain('Follow')
  })

  it('keeps the follow control on the roles that inherit from another one', async () => {
    await editorOn(CONNECTED_ACCOUNTS, {})

    await openPickerOf('Compaction')
    const follow = [...document.body.querySelectorAll('[role="option"]')].find((option) =>
      option.textContent?.includes('Follow main agent'),
    )

    expect(follow).toBeDefined()
  })
})
