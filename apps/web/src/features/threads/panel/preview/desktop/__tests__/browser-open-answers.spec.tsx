import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { useBrowserOpenAnswers } from '../use-browser-open-answers'

const openListeners = new Set<(raw: unknown) => void>()

const bridge = {
  onBrowserOpen: (listener: (raw: unknown) => void) => openListeners.add(listener),
  offBrowserOpen: (listener: (raw: unknown) => void) => openListeners.delete(listener),
  browserOpened: (answer: unknown) => {
    answered.push(answer)
    return Promise.resolve(true)
  },
}

const answered: unknown[] = []

const request = (args: { requestId: string; sessionId: string }) => ({
  ...args,
  url: 'https://example.com/a',
})

const settle = () => act(async () => new Promise<void>((done) => setTimeout(done, 0)))

const emit = (raw: unknown) =>
  act(async () => {
    for (const listener of [...openListeners]) listener(raw)
  })

async function mountAnswers(sessionId: string | undefined) {
  const { createRoot } = await import('react-dom/client')
  function Probe() {
    useBrowserOpenAnswers({ sessionId })
    return null
  }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<Probe />))
  await settle()
  return root
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Reflect.set(window, 'atlasDesktop', bridge)
})

afterEach(() => {
  answered.length = 0
})

afterAll(async () => {
  Reflect.deleteProperty(window, 'atlasDesktop')
  await unregisterDom()
})

describe('an open request for a session that is not on screen', () => {
  it('answers off screen at once instead of leaving the app to wait', async () => {
    const root = await mountAnswers('session-1')
    await emit(request({ requestId: 'open-1', sessionId: 'session-2' }))

    expect(answered).toEqual([{ requestId: 'open-1', problem: 'not-on-screen' }])
    await act(async () => root.unmount())
  })

  it('stays out of the way of the session on screen', async () => {
    const root = await mountAnswers('session-1')
    await emit(request({ requestId: 'open-1', sessionId: 'session-1' }))

    expect(answered).toEqual([])
    await act(async () => root.unmount())
  })

  it('answers for every session when no session view is open', async () => {
    const root = await mountAnswers(undefined)
    await emit(request({ requestId: 'open-1', sessionId: 'session-1' }))

    expect(answered).toEqual([{ requestId: 'open-1', problem: 'not-on-screen' }])
    await act(async () => root.unmount())
  })

  it('stays out of a request the app has already opened in the background', async () => {
    const root = await mountAnswers('session-1')
    await emit({
      ...request({ requestId: 'open-1', sessionId: 'session-2' }),
      sentAt: Date.now() - 5000,
    })

    expect(answered).toEqual([])
    await act(async () => root.unmount())
  })
})
