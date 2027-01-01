import type { ApiClient } from '@dltech/atlas-api-router'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { expoRouterMock } from '../../__tests__/react-native-mock'
import { commandOutputFake } from './command-output-fake'
import { screenFocusFake } from './screen-focus-fake'

const fake = commandOutputFake()
const screen = screenFocusFake()

mock.module('expo-router', () => ({
  ...expoRouterMock(),
  useFocusEffect: screen.useFocusEffect,
}))

const { useCommandOutput } = await import('../use-command-output')

type TProps = { api?: ApiClient | undefined; sessionId?: string | undefined; enabled: boolean }

const Probe = ({ api, sessionId, enabled }: TProps) => (
  <span>{useCommandOutput({ api, sessionId, callId: 'call_1', enabled })}</span>
)

const mounted = async (initial: TProps) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = async (props: TProps) => {
    await act(async () => root.render(<Probe {...props} />))
  }
  await render(initial)
  return { host, render, unmount: async () => act(async () => root.unmount()) }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => fake.reset())

const on = { api: fake.api, sessionId: 'ses_1', enabled: true }

describe('useCommandOutput', () => {
  it('subscribes to nothing while disabled, or without a session or an api', async () => {
    const probe = await mounted({ ...on, enabled: false })
    await probe.render({ ...on, sessionId: undefined })
    await probe.render({ ...on, api: undefined })

    expect(fake.subscriptions).toHaveLength(0)
    await probe.unmount()
  })

  it('returns the output as terminal text and stops on unmount', async () => {
    const probe = await mounted(on)
    expect(fake.subscriptions.map((entry) => entry.input)).toEqual([
      { sessionId: 'ses_1', callId: 'call_1' },
    ])

    await act(async () => fake.print('\u001b[32mok\u001b[0m\n10%\r100%\n'))
    expect(probe.host.textContent).toBe('ok\n100%')

    await probe.unmount()
    expect(fake.subscriptions[0]?.closed).toBe(true)
  })

  it('stops while another screen covers it and starts again on return', async () => {
    const probe = await mounted(on)
    await act(async () => fake.print('before'))

    await act(async () => screen.setFocused(false))
    expect(fake.subscriptions.map((entry) => entry.closed)).toEqual([true])
    expect(probe.host.textContent).toBe('before')

    await act(async () => screen.setFocused(true))
    expect(fake.subscriptions.map((entry) => entry.closed)).toEqual([true, false])
    await act(async () => fake.print('before and after'))
    expect(probe.host.textContent).toBe('before and after')
    await probe.unmount()
  })

  it('keeps the last text after it is disabled', async () => {
    const probe = await mounted(on)
    await act(async () => fake.print('last words'))
    await probe.render({ ...on, enabled: false })

    expect(fake.subscriptions[0]?.closed).toBe(true)
    expect(probe.host.textContent).toBe('last words')
    await probe.unmount()
  })
})
