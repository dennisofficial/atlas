import type { QueryClient } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import type { Root } from 'react-dom/client'

import { fakeFetch, type SeenCall, trpcOk } from '@/features/threads/data/__tests__/trpc-fake'

let root: Root | null = null
let container: HTMLDivElement | null = null
let queries: QueryClient | null = null

export const settle = (): Promise<void> =>
  act(async () => new Promise<void>((done) => setTimeout(done, 25)))

export const mountFactory = async (children: ReactNode): Promise<HTMLElement> => {
  const { createTestQueryClient, TestQueryProvider } = await import(
    '@/lib/__tests__/query-test-provider'
  )
  const { createRoot } = await import('react-dom/client')
  const { SidebarProvider } = await import('@dltech/atlas-ui/components/sidebar')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const client = createTestQueryClient()
  queries = client
  await act(async () =>
    root?.render(
      <TestQueryProvider client={client}>
        <SidebarProvider>{children}</SidebarProvider>
      </TestQueryProvider>,
    ),
  )
  await settle()
  await settle()
  return container
}

export const refreshFactoryPage = async (): Promise<void> => {
  await act(async () => {
    void queries?.invalidateQueries()
  })
  await settle()
  await settle()
}

export const unmountFactory = async (): Promise<void> => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  document.body.innerHTML = ''
}

const EMPTY: Record<string, unknown> = {
  'factory.list': { projects: [], decisions: [], decisionsTotal: 0 },
  'settings.list': { settings: [] },
  'sessions.list': { sessions: [] },
  'backlog.list': { items: [], total: 0 },
}

export const serveFactory = (replies: Record<string, () => Response | unknown>): SeenCall[] => {
  const calls: SeenCall[] = fakeFetch(() => {
    const url = calls.at(-1)?.url ?? ''
    const procedure = /trpc\/([\w.]+)/.exec(url)?.[1] ?? ''
    const reply = replies[procedure]
    if (reply === undefined) return trpcOk(EMPTY[procedure] ?? {})
    const value = reply()
    return value instanceof Response ? value : trpcOk(value)
  })
  return calls
}

export const callsTo = (args: { calls: readonly SeenCall[]; procedure: string }): SeenCall[] =>
  args.calls.filter((call) => call.url.includes(`/trpc/${args.procedure}`))

export const buttonIn = (host: ParentNode, label: string): HTMLButtonElement => {
  const button = [...host.querySelectorAll('button')].find(
    (candidate) =>
      (candidate.textContent ?? '').trim() === label ||
      candidate.getAttribute('aria-label') === label,
  )
  if (button === undefined) throw new Error(`no button labelled ${label}`)
  return button
}

export const press = async (element: HTMLElement): Promise<void> => {
  await act(async () => element.click())
  await settle()
}

export const pressBeforeRendering = async (...elements: HTMLElement[]): Promise<void> => {
  await act(async () => {
    for (const element of elements) element.click()
  })
  await settle()
}

export const enterValue = async ({
  element,
  value,
}: {
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  value: string
}): Promise<void> => {
  const isSelect = element instanceof window.HTMLSelectElement
  const prototype = isSelect
    ? window.HTMLSelectElement.prototype
    : element instanceof window.HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.dispatchEvent(new window.Event(isSelect ? 'change' : 'input', { bubbles: true }))
  })
  await settle()
}
