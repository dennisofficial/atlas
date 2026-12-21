import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, type ReactElement } from 'react'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

type DismissInput = { repoFullName: string }

const reported: string[] = []
const realSonner = { ...(await import('sonner')) }

mock.module('sonner', () => ({
  toast: {
    error: (message: string) => {
      reported.push(message)
    },
  },
}))

let dismissReply: (input: DismissInput) => Promise<void> = async () => {}

const realApiClient = { ...(await import('@/lib/api-client')) }

mock.module('@/lib/api-client', () => ({
  cloudCall: (promise: Promise<unknown>): Promise<unknown> => promise,
  api: {
    github: {
      dismissAppInstallNotice: {
        mutate: (input: DismissInput) => dismissReply(input),
      },
    },
  },
}))

const { createTestQueryClient, TestQueryProvider } = await import(
  '@/lib/__tests__/query-test-provider'
)
const { PollingNotice } = await import('../polling-notice')

const INSTALL_URL = 'https://github.com/apps/atlas-by-dl/installations/new'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('@/lib/api-client', () => realApiClient)
  mock.module('sonner', () => realSonner)
  await unregisterDom()
})

afterEach(() => {
  reported.length = 0
  dismissReply = async () => {}
  document.body.innerHTML = ''
})

const mount = async (element: ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(element))
  return () => act(async () => root.unmount())
}

const notice = () => (
  <TestQueryProvider client={createTestQueryClient()}>
    <PollingNotice repoFullName="compai/a" installUrl={INSTALL_URL} />
  </TestQueryProvider>
)

describe('PollingNotice', () => {
  it('reports a failed dismissal and leaves no rejection behind', async () => {
    const rejected: unknown[] = []
    const handleRejection = (reason: unknown): void => {
      rejected.push(reason)
    }
    dismissReply = async () => {
      throw new Error('offline')
    }
    process.on('unhandledRejection', handleRejection)
    const unmount = await mount(notice())
    try {
      const dismiss = document.body.querySelector<HTMLButtonElement>(
        'button[aria-label="Dismiss the polling notice for compai/a"]',
      )
      await act(async () => dismiss?.click())
      await act(async () => undefined)
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(reported).toEqual(['offline'])
      expect(rejected).toEqual([])
    } finally {
      process.off('unhandledRejection', handleRejection)
      await unmount()
    }
  })

  it('dismisses the repo of the notice', async () => {
    const dismissed: string[] = []
    dismissReply = async ({ repoFullName }) => {
      dismissed.push(repoFullName)
    }
    const unmount = await mount(notice())
    try {
      const dismiss = document.body.querySelector<HTMLButtonElement>(
        'button[aria-label="Dismiss the polling notice for compai/a"]',
      )
      await act(async () => dismiss?.click())
      await act(async () => undefined)

      expect(dismissed).toEqual(['compai/a'])
      expect(reported).toEqual([])
    } finally {
      await unmount()
    }
  })
})
