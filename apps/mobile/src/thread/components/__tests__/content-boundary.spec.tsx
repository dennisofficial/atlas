import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

import { ContentBoundary } from '../content-boundary'

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const Label = ({ text }: { text: string }) => createElement('span', null, text)

const Broken = (): never => {
  throw new Error('bad formula')
}

const renderInto = async (element: ReactNode) => {
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(element))
  return { host, root }
}

describe('ContentBoundary', () => {
  it('shows its children when they render', async () => {
    const { host, root } = await renderInto(
      <ContentBoundary fallback={<Label text="fallback" />}>
        <Label text="formula" />
      </ContentBoundary>,
    )
    expect(host.textContent).toBe('formula')
    await act(async () => root.unmount())
  })

  it('shows the fallback instead of throwing when a child throws', async () => {
    const original = console.error
    console.error = () => {}
    const { host, root } = await renderInto(
      <div>
        <Label text="before" />
        <ContentBoundary fallback={<Label text="fallback" />}>
          <Broken />
        </ContentBoundary>
        <Label text="after" />
      </div>,
    )
    console.error = original
    expect(host.textContent).toBe('beforefallbackafter')
    await act(async () => root.unmount())
  })
})
