import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { useTurnEndCount } from '../use-turn-end-count'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

async function mount(working: boolean) {
  const root = createRoot(document.createElement('div'))
  let latest: number | null = null
  function Probe(props: { working: boolean }) {
    latest = useTurnEndCount(props.working)
    return null
  }
  await act(async () => root.render(<Probe working={working} />))
  return {
    update: (next: boolean) => act(async () => root.render(<Probe working={next} />)),
    count: () => latest,
  }
}

describe('useTurnEndCount', () => {
  it('counts each change from working to idle and nothing else', async () => {
    const probe = await mount(true)
    expect(probe.count()).toBe(0)
    await probe.update(false)
    expect(probe.count()).toBe(1)
    await probe.update(false)
    expect(probe.count()).toBe(1)
    await probe.update(true)
    expect(probe.count()).toBe(1)
    await probe.update(false)
    expect(probe.count()).toBe(2)
  })

  it('starts at zero when it mounts idle', async () => {
    const probe = await mount(false)
    await probe.update(false)
    expect(probe.count()).toBe(0)
  })
})
