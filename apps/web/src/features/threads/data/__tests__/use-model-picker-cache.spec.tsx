import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToString } from 'react-dom/server'

import { EModelProviderStatus, type ModelsResponse } from '@dltech/atlas-wire/web'

import { resetTrpc, restoreTrpc } from '@/lib/__tests__/fake-trpc'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { MODELS_CACHE_KEY, readModelsCache, writeModelsCache } from '../models-source-cache'

const { useModelPicker } = await import('../use-model-picker')

type Picker = ReturnType<typeof useModelPicker>

const response: ModelsResponse = {
  providers: [
    {
      id: 'anthropic',
      label: 'Claude Plan',
      status: EModelProviderStatus.Connected,
      live: true,
      models: [
        { id: 'anthropic/opus-5-5', label: 'Opus 5.5', contextWindow: 200_000, efforts: [] },
      ],
    },
  ],
}

const unmounts: Array<() => void> = []

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

beforeEach(() => {
  resetTrpc()
  window.localStorage.clear()
})

afterEach(async () => {
  for (const unmount of unmounts.splice(0)) await act(async () => unmount())
  restoreTrpc()
})

async function mountPicker(): Promise<{ current: () => Picker }> {
  let latest: Picker | null = null
  function Probe() {
    latest = useModelPicker()
    return null
  }
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <TestQueryProvider client={createTestQueryClient()}>
        <Probe />
      </TestQueryProvider>,
    ),
  )
  unmounts.push(() => {
    root.unmount()
    host.remove()
  })
  return {
    current: () => {
      if (latest === null) throw new Error('picker not rendered')
      return latest
    },
  }
}

describe('models source cache', () => {
  it('round-trips a response and rejects a malformed one', () => {
    writeModelsCache(response)
    expect(readModelsCache()).toEqual(response)
    window.localStorage.setItem(
      MODELS_CACHE_KEY,
      JSON.stringify({ v: 1, response: { providers: 3 } }),
    )
    expect(readModelsCache()).toBeUndefined()
    window.localStorage.setItem(MODELS_CACHE_KEY, JSON.stringify({ v: 2, response }))
    expect(readModelsCache()).toBeUndefined()
  })

  it('lists the cached models on the first committed render while the fetch is pending', async () => {
    writeModelsCache(response)
    const picker = await mountPicker()
    expect(picker.current().ready).toBe(false)
    expect(picker.current().options.models.map((model) => model.label)).toEqual(['Opus 5.5'])
  })

  it('lists nothing without a cache', async () => {
    const picker = await mountPicker()
    expect(picker.current().options.models).toEqual([])
  })

  it('does not touch localStorage during server render', () => {
    writeModelsCache(response)
    function Probe() {
      return <span>{useModelPicker().options.models.length}</span>
    }
    expect(
      renderToString(
        <TestQueryProvider client={createTestQueryClient()}>
          <Probe />
        </TestQueryProvider>,
      ),
    ).toContain('>0<')
  })
})
