import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { EAuthor, EEntryKind } from '@dltech/atlas-client/transcript'
import { withCarriedRequest } from '@dltech/atlas-core'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { noticeItemOf } from '../../data/transcript-notices'
import { TranscriptNotice } from '../transcript-notice'

let root: Root

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(unregisterDom)
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.innerHTML = ''
})

const summary = '# Plan\n\n- **Check** `orders.csv` and [the sample](https://example.com/sample)'
const request = 'Operator: **literal** [a](b)\n# keep `ticks` and <tags>'

async function openSummary(automatic?: boolean) {
  const item = noticeItemOf({
    kind: EEntryKind.HistoryCompacted,
    author: EAuthor.Model,
    key: 'summary',
    text: withCarriedRequest({ summary, carried: [request] }),
    compactedEntries: 128,
    automatic,
  })
  if (item === null) throw new Error('Missing notice')
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const pod = { phase: undefined, sandboxReason: undefined, agent37Status: undefined }
  await act(async () => root.render(<TranscriptNotice item={item} now={0} pod={pod} />))
  const trigger = container.querySelector<HTMLButtonElement>(
    '[data-slot="trace-collapsible-trigger"]',
  )
  expect(trigger?.textContent).toBe(
    automatic ? 'Context above summarized automatically' : 'Context above summarized',
  )
  expect(container.textContent).not.toContain('orders.csv')
  await act(async () => trigger?.click())
  return container
}

describe('transcript summaries', () => {
  it('opens an automatic summary as a reply with a literal copy of the latest messages', async () => {
    const view = await openSummary(true)
    expect(view.querySelector('h1')?.textContent).toBe('Plan')
    expect(view.querySelector('li [data-streamdown="strong"]')?.textContent).toBe('Check')
    expect(view.querySelector('code')?.textContent).toBe('orders.csv')
    expect(view.querySelector('a')?.getAttribute('href')).toBe('https://example.com/sample')
    expect(view.querySelectorAll('a')).toHaveLength(1)
    expect(view.textContent).toContain(request)
  })

  it('opens a manual summary under a short title instead of truncating it in the title', async () => {
    const view = await openSummary()
    const box = view.querySelector('[aria-label="Context above summarized"]')
    expect(box?.querySelector('h1')?.textContent).toBe('Plan')
    expect(box?.textContent).toContain(request)
  })
})
