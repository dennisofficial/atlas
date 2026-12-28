import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { contextSummary } from '../../fixtures/context-summary'
import { ENoticeTone, HarnessNotice, type HarnessNoticeProps } from '../harness-notice'
import { MessageResponse } from '../message-response'

const fade = '[data-slot="notice-scroll-fade"]'
let root: Root

beforeAll(() => {
  GlobalRegistrator.register()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})
afterAll(() => GlobalRegistrator.unregister())
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.innerHTML = ''
})

async function openNotice(props: Pick<HarnessNoticeProps, 'body' | 'markdown'>) {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root.render(<HarnessNotice title="Context" tone={ENoticeTone.Quiet} {...props} />),
  )
  const trigger = container.querySelector<HTMLButtonElement>(
    '[data-slot="trace-collapsible-trigger"]',
  )
  await act(async () => trigger?.click())
  return container
}

function viewport(container: HTMLElement) {
  const box = container.querySelector<HTMLElement>('[aria-label="Context"]')
  if (box === null) throw new Error('No labeled scroll area')
  return box
}

describe('HarnessNotice body format', () => {
  it('leaves plain output in the original monospace box even if it looks like Markdown', async () => {
    const body = '# output\n\n**warning**'
    const container = await openNotice({ body })
    expect(container.querySelector('pre')?.textContent).toBe(body)
    expect(container.querySelector('[data-streamdown="strong"]')).toBeNull()
    expect(container.querySelector(fade)).toBeNull()
  })

  it('renders a short Markdown body with no fade', async () => {
    const container = await openNotice({ markdown: MessageResponse, body: '**Done**' })
    const box = viewport(container)
    expect(box.querySelector('[data-streamdown="strong"]')?.textContent).toBe('Done')
    expect(container.querySelector(fade)).toBeNull()
  })

  it('offers keyboard scrolling and only fades the edge while more content follows', async () => {
    const container = await openNotice({ markdown: MessageResponse, body: contextSummary })
    const box = viewport(container)
    expect(box.querySelector('li code')?.textContent).toBe('export-orders.spec.ts')
    Object.defineProperties(box, {
      clientHeight: { value: 256 },
      scrollHeight: { value: 4096 },
    })
    const scrollTo = async (top: number) => {
      await act(async () => {
        box.scrollTop = top
        box.dispatchEvent(new Event('scroll'))
      })
    }
    await scrollTo(0)
    expect(box.tabIndex).toBe(0)
    expect(container.querySelector(fade)).not.toBeNull()
    await scrollTo(2048)
    expect(container.querySelector(fade)).not.toBeNull()
    await scrollTo(3840)
    expect(container.querySelector(fade)).toBeNull()
    await scrollTo(0)
    expect(container.querySelector(fade)).not.toBeNull()
  })
})
