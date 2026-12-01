import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import type { SkillSummary } from '@dltech/atlas-wire/web'
import { ESkillScope } from '@dltech/atlas-wire/web'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

const realNavigation = { ...(await import('next/navigation')) }

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => undefined }),
}))

const { SkillsListPage } = await import('../skills-list-view')
const originalFetch = globalThis.fetch

const SUMMARY: SkillSummary = {
  name: 'review',
  description: '',
  fileCount: 1,
  sizeBytes: 10,
  updatedAt: '2026-11-01T00:00:00Z',
  usage: { usedCount: 0, lastUsedAt: null },
  origin: 'personal',
  overridesBuiltIn: false,
  usagePending: true,
}

const DETAIL_HREF = (name: string) => `/settings/skills/${name}`

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
  globalThis.fetch = originalFetch
})

function rowNamed({ element, name }: { element: HTMLElement; name: string }): HTMLTableRowElement {
  const row = [...element.querySelectorAll<HTMLTableRowElement>('tbody tr')].find((candidate) =>
    candidate.textContent?.includes(name),
  )
  if (row === undefined) throw new Error(`no row for ${name}`)
  return row
}

async function click(target: Element): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

async function renderPage() {
  const usage = Promise.withResolvers<Response>()
  const calls: string[] = []
  globalThis.fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0]) => {
      const url = String(input)
      calls.push(url)
      if (url.includes('skills.usage')) return usage.promise
      return Response.json({ result: { data: { skills: [SUMMARY] } } })
    },
    { preconnect: originalFetch.preconnect },
  )
  const client = createTestQueryClient()
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () =>
    mounted.render(
      <TestQueryProvider client={client}>
        <SkillsListPage
          target={{ scope: ESkillScope.Personal }}
          title="Skills"
          description="Your skills"
          detailHref={DETAIL_HREF}
        />
      </TestQueryProvider>,
    ),
  )
  await act(async () => new Promise((done) => setTimeout(done, 20)))
  return { element: container, usage, calls, client }
}

describe('Skills page separate usage', () => {
  it('renders the list while usage is pending then shows the received counts', async () => {
    const { element, usage, calls, client } = await renderPage()
    expect(rowNamed({ element, name: 'review' }).textContent).toContain('—')
    expect(rowNamed({ element, name: 'review' }).textContent).not.toContain('Never used')
    expect(calls.filter((url) => url.includes('skills.list'))).toHaveLength(1)
    expect(calls.filter((url) => url.includes('skills.usage'))).toHaveLength(1)
    await act(async () =>
      usage.resolve(
        Response.json({
          result: { data: { usage: { review: { usedCount: 9, lastUsedAt: null } } } },
        }),
      ),
    )
    await act(async () => new Promise((done) => setTimeout(done, 20)))
    expect(rowNamed({ element, name: 'review' }).textContent).toContain('Used 9 times')
    client.clear()
  })

  it('refetches only usage when the period changes and labels the options', async () => {
    const { element, usage, calls, client } = await renderPage()
    await act(async () =>
      usage.resolve(
        Response.json({
          result: { data: { usage: { review: { usedCount: 9, lastUsedAt: null } } } },
        }),
      ),
    )
    await act(async () => new Promise((done) => setTimeout(done, 20)))
    const group = element.querySelector('[aria-label="Usage period"]')
    const labels = [...(group?.querySelectorAll('button') ?? [])].map((item) => item.textContent)
    expect(labels).toEqual(['7 days', '30 days', 'All time'])
    const week = [...(group?.querySelectorAll('button') ?? [])].find(
      (item) => item.textContent === '7 days',
    )
    if (week === undefined) throw new Error('no 7 days option')
    await click(week)
    await act(async () => new Promise((done) => setTimeout(done, 20)))
    const usageCalls = calls.filter((url) => url.includes('skills.usage'))
    expect(usageCalls).toHaveLength(2)
    expect(
      JSON.parse(new URL(usageCalls[0] ?? '', 'http://test').searchParams.get('input') ?? '{}'),
    ).toMatchObject({ period: '30d' })
    expect(
      JSON.parse(new URL(usageCalls[1] ?? '', 'http://test').searchParams.get('input') ?? '{}'),
    ).toMatchObject({ period: '7d' })
    expect(calls.filter((url) => url.includes('skills.list'))).toHaveLength(1)
    expect(rowNamed({ element, name: 'review' }).textContent).toContain('—')
    client.clear()
  })

  it('keeps the page usable and the usage empty after a timeout without retrying', async () => {
    const { element, usage, calls, client } = await renderPage()
    await act(async () => usage.reject(new DOMException('Timed out', 'TimeoutError')))
    await act(async () => new Promise((done) => setTimeout(done, 20)))
    expect(rowNamed({ element, name: 'review' }).textContent).toContain('—')
    expect(element.querySelector('tbody a')?.getAttribute('href')).toBe(DETAIL_HREF('review'))
    expect(calls.filter((url) => url.includes('skills.usage'))).toHaveLength(1)
    client.clear()
  })
})
