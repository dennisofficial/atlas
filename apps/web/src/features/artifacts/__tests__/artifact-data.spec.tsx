import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import * as realNavigation from 'next/navigation'

import type { ArtifactDataEntry } from '@dltech/atlas-wire/web'

import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { artifactSummary, buildSummary } from './fixtures'

type SavedCall = { ref: string; key: string; value: unknown }

const calls = { saved: [] as SavedCall[], deleted: [] as string[] }
const state = { entries: [] as ArtifactDataEntry[], values: {} as Record<string, unknown> }

function entryOf(key: string): ArtifactDataEntry {
  return (
    state.entries.find((entry) => entry.key === key) ?? {
      key,
      size: 2,
      updatedAt: new Date().toISOString(),
    }
  )
}

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => undefined }),
}))

mock.module('../artifacts-api', () => ({
  ARTIFACTS_KEY: 'artifacts',
  artifactKeyOf: (ref: string) => `artifact:${ref}`,
  artifactDataKeyOf: (ref: string) => `artifact-data:${ref}`,
  artifactDataValueKeyOf: ({ ref, key }: { ref: string; key: string }) =>
    `artifact-data:${ref}:${key}`,
  fetchArtifacts: async () => ({ artifacts: [] }),
  fetchArtifact: async () => ({ artifact: artifactSummary(), build: buildSummary() }),
  deleteArtifact: async () => ({ ok: true }),
  fetchArtifactData: async () => ({ entries: state.entries }),
  fetchArtifactDataValue: async ({ key }: { key: string }) => ({
    entry: key in state.values ? { ...entryOf(key), value: state.values[key] } : null,
  }),
  saveArtifactDataValue: async (args: SavedCall) => {
    calls.saved.push(args)
    state.values[args.key] = args.value
    if (!state.entries.some((entry) => entry.key === args.key)) {
      state.entries = [...state.entries, entryOf(args.key)]
    }
    return { entry: entryOf(args.key) }
  },
  deleteArtifactDataValue: async ({ key }: { key: string }) => {
    calls.deleted.push(key)
    state.entries = state.entries.filter((entry) => entry.key !== key)
    delete state.values[key]
    return { deleted: true }
  },
}))

const { ArtifactDetail } = await import('../artifact-detail-view')

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

beforeEach(() => {
  calls.saved.length = 0
  calls.deleted.length = 0
  state.values = {}
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
})

const settle = (ms = 40) =>
  act(async () => void (await new Promise((done) => setTimeout(done, ms))))

const click = async (element: Element | null | undefined): Promise<void> => {
  await act(async () => {
    if (element instanceof window.HTMLElement) element.click()
  })
}

const typeInto = async (
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): Promise<void> => {
  const prototype =
    element instanceof window.HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const buttonNamed = (name: string): Element | undefined =>
  [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)

const buttonLabelled = (label: string): Element | undefined =>
  [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('aria-label') === label,
  )

const keyRows = (): Element[] => [...document.querySelectorAll('ul > li > button')]

const rowNamed = (key: string): Element | undefined =>
  keyRows().find((row) => row.querySelector('span')?.textContent === key)

const openDataTab = async (): Promise<void> => {
  const tab = [...document.querySelectorAll('[role="tab"]')].find(
    (element) => element.textContent === 'Data',
  )
  await click(tab)
  await settle()
}

async function mount(): Promise<void> {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root?.render(
      <TestQueryProvider client={createTestQueryClient()}>
        <ArtifactDetail data={{ artifact: artifactSummary(), build: buildSummary() }} />
      </TestQueryProvider>,
    ),
  )
  await settle()
}

describe('the artifact Data tab', () => {
  beforeEach(() => {
    state.entries = [
      {
        key: 'visits',
        size: 12,
        updatedAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
      },
      {
        key: 'config',
        size: 2048,
        updatedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ]
    state.values = { config: { theme: 'dark' }, visits: 41 }
  })

  it('switches from the preview to the stored keys, sorted by key', async () => {
    await mount()
    expect(document.querySelector('iframe')).not.toBeNull()

    await openDataTab()

    expect(document.querySelector('iframe')).toBeNull()
    expect(keyRows().map((row) => row.querySelector('span')?.textContent)).toEqual([
      'config',
      'visits',
    ])
    expect(rowNamed('config')?.textContent).toContain('2.0 KB')
    expect(rowNamed('visits')?.textContent).toContain('12 B')
    expect(rowNamed('visits')?.textContent).toContain('3h ago')
  })

  it('opens a key, edits its JSON and saves the parsed value', async () => {
    await mount()
    await openDataTab()
    await click(rowNamed('config'))
    await settle()

    const editor = document.body.querySelector<HTMLTextAreaElement>('textarea')
    if (editor === null) throw new Error('the value editor did not render')
    expect(editor.value).toBe('{\n  "theme": "dark"\n}')

    await typeInto(editor, '{"theme":"light","pages":3}')
    const save = buttonNamed('Save')
    expect(save?.hasAttribute('disabled')).toBe(false)
    await click(save)
    await settle()

    expect(calls.saved).toHaveLength(1)
    expect(calls.saved[0]).toEqual({
      ref: 'ab12cd34ef56',
      key: 'config',
      value: { theme: 'light', pages: 3 },
    })
    expect(buttonNamed('Save')?.hasAttribute('disabled')).toBe(true)
  })

  it('shows the value it saved after the key is closed and opened again', async () => {
    await mount()
    await openDataTab()
    await click(rowNamed('visits'))
    await settle()

    const editor = document.body.querySelector<HTMLTextAreaElement>('textarea')
    if (editor === null) throw new Error('the value editor did not render')
    expect(editor.value).toBe('41')

    await typeInto(editor, '42')
    await click(buttonNamed('Save'))
    await settle()

    await click(rowNamed('config'))
    await settle()
    await click(rowNamed('visits'))
    await settle()

    const reopened = document.body.querySelector<HTMLTextAreaElement>('textarea')
    expect(reopened?.value).toBe('42')
  })

  it('keeps save disabled and shows the parse error when the draft is not JSON', async () => {
    await mount()
    await openDataTab()
    await click(rowNamed('visits'))
    await settle()

    const editor = document.body.querySelector<HTMLTextAreaElement>('textarea')
    if (editor === null) throw new Error('the value editor did not render')
    await typeInto(editor, '{')

    expect(document.body.textContent).toContain('This is not valid JSON.')
    expect(buttonNamed('Save')?.hasAttribute('disabled')).toBe(true)
    expect(calls.saved).toHaveLength(0)
  })

  it('adds a key from the add form', async () => {
    await mount()
    await openDataTab()
    await click(buttonLabelled('Add key'))
    await settle()

    const keyField = document.querySelector<HTMLInputElement>('#artifact-data-key')
    if (keyField === null) throw new Error('the key field did not render')
    await typeInto(keyField, 'signups')
    await settle()

    await click(buttonNamed('Add'))
    await settle()

    expect(calls.saved).toEqual([{ ref: 'ab12cd34ef56', key: 'signups', value: {} }])
    expect(rowNamed('signups')).not.toBeUndefined()
  })

  it('deletes a key after the confirmation', async () => {
    await mount()
    await openDataTab()
    await click(rowNamed('visits'))
    await settle()

    await click(buttonLabelled('Delete the visits key'))
    await settle()
    expect(document.body.textContent).toContain('Delete visits?')

    await click(buttonNamed('Delete key'))
    await settle()

    expect(calls.deleted).toEqual(['visits'])
    expect(rowNamed('visits')).toBeUndefined()
  })

  it('says where data comes from when the store is empty', async () => {
    state.entries = []
    state.values = {}
    await mount()
    await openDataTab()

    const text = document.body.textContent ?? ''
    expect(text).toContain('No data yet')
    expect(text).toContain('window.atlas.storage.set')
    expect(text).toContain('artifact_data')
  })
})
