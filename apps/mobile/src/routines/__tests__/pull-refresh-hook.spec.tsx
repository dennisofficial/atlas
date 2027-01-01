import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act, useCallback } from 'react'

import { useApiResource } from '../../settings/use-api-resource'
import { usePullRefresh } from '../use-pull-refresh'

const mount = async (request: () => Promise<string | null>) => {
  const { createRoot } = await import('react-dom/client')
  const shown: boolean[] = []
  let pull = () => {}
  const Probe = () => {
    const load = useCallback(request, [])
    const { settled, reload } = useApiResource({ load, deps: [load] })
    const { refreshing, handleRefresh } = usePullRefresh({ settled, reload })
    pull = handleRefresh
    shown.push(refreshing)
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  return {
    shown,
    pull: () => act(async () => pull()),
    unmount: () => act(async () => root.unmount()),
  }
}

describe('pulling to refresh a resource', () => {
  beforeAll(() => {
    GlobalRegistrator.register()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  it.each([
    ['ends at once', async () => null],
    ['fails', async () => Promise.reject(new Error('offline'))],
  ])('stops spinning when the load %s', async (_name, request) => {
    const mounted = await mount(request)
    await mounted.pull()
    expect(mounted.shown).toContain(true)
    expect(mounted.shown.at(-1)).toBe(false)
    await mounted.unmount()
  })

  it('spins until a slow load ends', async () => {
    const waiting: (() => void)[] = []
    const mounted = await mount(
      () => new Promise((resolve) => waiting.push(() => resolve('loaded'))),
    )
    await act(async () => waiting.shift()?.())
    await mounted.pull()
    expect(mounted.shown.at(-1)).toBe(true)
    await act(async () => waiting.shift()?.())
    expect(mounted.shown.at(-1)).toBe(false)
    await mounted.unmount()
  })
})
