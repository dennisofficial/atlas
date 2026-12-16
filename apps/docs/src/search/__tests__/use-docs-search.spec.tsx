import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { act } from 'react'
import type { SearchIndex } from '../engine'
import type { SearchEntry } from '../types'
import { useDocsSearch } from '../use-docs-search'

const A: SearchEntry = { url: '/a', product: 'P', title: 'Alpha', excerpt: 'a', keywords: ['a'] }
const B: SearchEntry = { url: '/b', product: 'P', title: 'Beta', excerpt: 'b', keywords: ['b'] }

let mergeResolve: (entries: SearchEntry[]) => void = () => undefined

function fakeIndex(): SearchIndex {
  return {
    search: () => [A],
    searchMore: () =>
      new Promise<SearchEntry[]>((resolve) => {
        mergeResolve = resolve
      }),
    warm: () => undefined,
  }
}

function Probe({ hold }: { hold: { current: boolean } }) {
  const search = useDocsSearch({ hold, load: async () => fakeIndex() })
  return (
    <div>
      <input
        aria-label="query"
        value={search.query}
        onChange={(event) => search.setQuery(event.target.value)}
      />
      <ul>
        {search.results.map((entry) => (
          <li key={entry.url}>{entry.title}</li>
        ))}
      </ul>
    </div>
  )
}

let root: { render: (node: React.ReactElement) => void; unmount: () => void } | null = null
let container: HTMLElement | null = null

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function settle(times = 10) {
  for (let index = 0; index < times; index++) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

async function mount(node: React.ReactElement) {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  container = host
  root = createRoot(host)
  await act(async () => root?.render(node))
}

const titles = () => [...(container?.querySelectorAll('li') ?? [])].map((item) => item.textContent)

beforeAll(() => {
  GlobalRegistrator.register()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(async () => {
  if (root !== null) await act(async () => root?.unmount())
  root = null
  container?.remove()
  container = null
  mergeResolve = () => undefined
})

describe('useDocsSearch merge', () => {
  test('applies the semantic merge when no selection is active', async () => {
    const hold = { current: false }
    await mount(<Probe hold={hold} />)
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'a'))
    await settle()
    expect(titles()).toEqual(['Alpha'])
    await act(async () => mergeResolve([B]))
    await settle()
    expect(titles()).toEqual(['Beta'])
  })

  test('ignores the semantic merge once a keyboard selection is active', async () => {
    const hold = { current: false }
    await mount(<Probe hold={hold} />)
    const input = container?.querySelector('input') as HTMLInputElement
    await act(async () => setValue(input, 'a'))
    await settle()
    expect(titles()).toEqual(['Alpha'])
    hold.current = true
    await act(async () => mergeResolve([B]))
    await settle()
    expect(titles()).toEqual(['Alpha'])
  })
})
