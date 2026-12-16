import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import type { SessionFileTarget } from '../context-viewer-state'
import { act } from 'react'

const realNavigation = { ...(await import('next/navigation')) }
let search = new URLSearchParams()
const replaced: string[] = []

mock.module('next/navigation', () => ({
  ...realNavigation,
  usePathname: () => '/sessions/ses_1',
  useSearchParams: () => search,
  useRouter: () => ({ replace: (href: string) => replaced.push(href) }),
}))

const { useSessionSnapshotSearch } = await import('../use-session-snapshot-search')

let seen: SessionFileTarget | undefined

function Harness() {
  useSessionSnapshotSearch((target) => {
    seen = target
  })
  return null
}

const mount = async () => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<Harness />))
  await act(async () => root.unmount())
}

beforeAll(() => {
  registerDom('http://localhost/sessions/ses_1')
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
  replaced.length = 0
  seen = undefined
  search = new URLSearchParams()
})

describe('useSessionSnapshotSearch', () => {
  it('holds the linked snapshot and strips its params while keeping the rest', async () => {
    search = new URLSearchParams({
      snapshot: '3f7d1d9c-2b5a-4b1a-9df0-1b2c3d4e5f60',
      name: 'report.txt',
      source: '/workspace/out/report.txt',
      agent: 'agent-1',
    })
    await mount()

    expect(seen).toEqual({
      kind: 'snapshot',
      snapshot: {
        uploadId: '3f7d1d9c-2b5a-4b1a-9df0-1b2c3d4e5f60',
        name: 'report.txt',
        source: '/workspace/out/report.txt',
      },
    })
    expect(replaced).toEqual(['/sessions/ses_1?agent=agent-1'])
  })

  it('drops the query when nothing else is in it', async () => {
    search = new URLSearchParams({
      snapshot: '3f7d1d9c-2b5a-4b1a-9df0-1b2c3d4e5f60',
      name: 'report.txt',
    })
    await mount()

    expect(replaced).toEqual(['/sessions/ses_1'])
  })

  it('leaves a plain session URL alone', async () => {
    search = new URLSearchParams({ agent: 'agent-1' })
    await mount()

    expect(seen).toBeUndefined()
    expect(replaced).toEqual([])
  })
})
