import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { CloudApiError } from '@/lib/cloud-api'

import type { FileSource } from '../file-source'
import {
  EFileSearchStatus,
  SEARCH_DEBOUNCE_MS,
  useFileSearch,
  type FileSearchView,
} from '../use-file-search'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await unregisterDom()
})

const sourceOf = (search: FileSource['search']): FileSource => ({
  browse: async () => [],
  search,
  read: async () => {
    throw new Error('unexpected read')
  },
})

async function searchView(args: { source: FileSource; query: string }): Promise<FileSearchView> {
  const latest: { current?: FileSearchView } = {}
  function Probe() {
    latest.current = useFileSearch({ source: args.source, query: args.query })
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  await act(async () => Bun.sleep(SEARCH_DEBOUNCE_MS + 20))
  const view = latest.current
  await act(async () => root.unmount())
  if (view === undefined) throw new Error('the probe never rendered')
  return view
}

describe('useFileSearch', () => {
  it('shows the paths the source found', async () => {
    const hit = { path: 'src/a.ts', positions: [4] }
    const view = await searchView({
      source: sourceOf(async () => ({ paths: [hit], truncated: false })),
      query: 'a.ts',
    })

    expect(view).toEqual({ status: EFileSearchStatus.Ready, paths: [hit], truncated: false })
  })

  it('shows an API refusal as a failure with its message', async () => {
    const view = await searchView({
      source: sourceOf(async () => {
        throw new CloudApiError({ message: 'search is not available', status: 501 })
      }),
      query: 'a',
    })

    expect(view).toEqual({ status: EFileSearchStatus.Failed, message: 'search is not available' })
  })

  it('shows a failure with no message as a failed request', async () => {
    const view = await searchView({
      source: sourceOf(async () => {
        throw new Error('')
      }),
      query: 'a',
    })

    expect(view).toEqual({ status: EFileSearchStatus.Failed, message: 'Request failed' })
  })

  it('is idle for a blank query', async () => {
    const view = await searchView({
      source: sourceOf(async () => {
        throw new Error('unexpected search')
      }),
      query: '  ',
    })

    expect(view).toEqual({ status: EFileSearchStatus.Idle })
  })
})
