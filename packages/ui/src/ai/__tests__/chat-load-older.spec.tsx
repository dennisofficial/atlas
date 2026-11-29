import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it, setSystemTime } from 'bun:test'
import type { ReactElement } from 'react'
import { act } from 'react'

GlobalRegistrator.register()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const { LOAD_OLDER_RETRY_MS, LOAD_OLDER_THRESHOLD_PX, useLoadOlder } = await import(
  '../chat-load-older'
)

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

let root: { render: (node: ReactElement) => void; unmount: () => void } | null = null

afterEach(async () => {
  setSystemTime()
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const mount = async (onLoadOlder: (() => Promise<number>) | undefined) => {
  const calls: number[] = []
  let trigger: ((offset: number) => void) | undefined
  function Probe() {
    trigger = useLoadOlder({ onLoadOlder })
    return null
  }
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  root = createRoot(host)
  await act(async () => root?.render(<Probe />))
  return {
    calls,
    scrollTo: (offset: number) => trigger?.(offset),
  }
}

describe('useLoadOlder', () => {
  it('calls once while a load is in flight, then again once it settles', async () => {
    const calls: number[] = []
    let resolve: ((count: number) => void) | undefined
    const probe = await mount(
      () =>
        new Promise<number>((settle) => {
          calls.push(1)
          resolve = settle
        }),
    )
    await act(async () => probe.scrollTo(0))
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(1)
    await act(async () => {
      resolve?.(5)
      await Promise.resolve()
    })
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(2)
  })

  it('ignores scrolls below the top threshold', async () => {
    const calls: number[] = []
    const probe = await mount(async () => {
      calls.push(1)
      return 3
    })
    await act(async () => probe.scrollTo(LOAD_OLDER_THRESHOLD_PX + 1))
    expect(calls).toHaveLength(0)
  })

  it('holds retries for the cooldown after the follower reports nothing older', async () => {
    setSystemTime(new Date('2026-11-29T10:00:00.000Z'))
    const calls: number[] = []
    const probe = await mount(async () => {
      calls.push(1)
      return 0
    })
    await act(async () => probe.scrollTo(0))
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(1)
    setSystemTime(new Date('2026-11-29T10:00:00.000Z').getTime() + LOAD_OLDER_RETRY_MS - 1)
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(1)
    setSystemTime(new Date('2026-11-29T10:00:00.000Z').getTime() + LOAD_OLDER_RETRY_MS)
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(2)
  })

  it('retries after the cooldown when a load rejects', async () => {
    setSystemTime(new Date('2026-11-29T10:00:00.000Z'))
    const calls: number[] = []
    const probe = await mount(async () => {
      calls.push(1)
      throw new Error('down')
    })
    await act(async () => probe.scrollTo(0))
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(1)
    setSystemTime(new Date('2026-11-29T10:00:00.000Z').getTime() + LOAD_OLDER_RETRY_MS)
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(2)
  })

  it('does not hold retries after a load that found events', async () => {
    const calls: number[] = []
    const probe = await mount(async () => {
      calls.push(1)
      return 4
    })
    await act(async () => probe.scrollTo(0))
    await act(async () => probe.scrollTo(0))
    expect(calls).toHaveLength(2)
  })

  it('does nothing without a load older handler', async () => {
    const probe = await mount(undefined)
    await act(async () => probe.scrollTo(0))
    expect(probe.calls).toHaveLength(0)
  })
})
