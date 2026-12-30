import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { answerTrpc, resetTrpc, restoreTrpc, trpcFailure } from '@/lib/__tests__/fake-trpc'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { SessionServicesSection } from '../details/services-section'
import { SessionPaneProvider } from '../pane-value'
import { paneValueFixture, serviceRowFixture } from './fixture'

const mounted: Array<() => void> = []

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

beforeEach(() => resetTrpc())

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await act(async () => unmount())
  restoreTrpc()
})

const refuseLog = (args: { status: number; message: string; detailsCode: string }) =>
  answerTrpc(() => trpcFailure({ ...args, rpcCode: -32603, name: 'REFUSED', path: 'services.log' }))

const openLog = async (): Promise<string> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted.push(() => {
    root.unmount()
    container.remove()
  })
  const pane = paneValueFixture()
  const client = createTestQueryClient()
  await act(async () =>
    root.render(
      <TestQueryProvider client={client}>
        <SessionPaneProvider
          value={{ ...pane, view: { ...pane.view, serviceRows: [serviceRowFixture()] } }}
        >
          <SessionServicesSection />
        </SessionPaneProvider>
      </TestQueryProvider>,
    ),
  )
  const settled = new Promise<void>((resolve) => {
    client.getQueryCache().subscribe(({ query }) => {
      if (query.state.status === 'error') resolve()
    })
  })
  await act(async () => {
    container
      .querySelector('[aria-label="Open the web log"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await act(async () => settled)
  return document.body.textContent ?? ''
}

describe('a service log the API refuses', () => {
  it('says the pod is asleep when the pod is not ready', async () => {
    refuseLog({ status: 412, message: 'pod is asleep', detailsCode: 'pod-not-ready' })

    expect(await openLog()).toContain('The pod is asleep. Wake it to read the log.')
  })

  it('says the log is unavailable for any other refusal', async () => {
    refuseLog({ status: 400, message: 'boom', detailsCode: 'unreadable' })

    expect(await openLog()).toContain('The log is unavailable.')
  })
})
