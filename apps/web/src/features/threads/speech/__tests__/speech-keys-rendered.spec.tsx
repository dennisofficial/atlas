import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'

import { speechSegmentsOf } from '@dltech/atlas-core'

import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { EMPTY_PREVIEWS } from '../../data/use-previews'
import { PreviewsProvider } from '../../panel/previews-context'
import { TranscriptMarkdown } from '../../transcript/transcript-markdown'
import { speechPluginsOf } from '../speech-plugins'

const REPLY = [
  'The tunnel dropped because the pod slept. When it woke, a second tunnel started.',
  '',
  '- `tunnel-supervisor.ts` restarts the **process** too early.',
  '- The health check trusts a registered tunnel.',
  '',
  '```ts',
  'await supervisor.stop()',
  '```',
  '',
  'Do you want the pull request now?',
].join('\n')

const client = createTestQueryClient()

const markdownOf = (args: { streaming: boolean }): ReactElement => (
  <TestQueryProvider client={client}>
    <PreviewsProvider value={EMPTY_PREVIEWS}>
      <TranscriptMarkdown isAnimating={args.streaming} {...speechPluginsOf(args)}>
        {REPLY}
      </TranscriptMarkdown>
    </PreviewsProvider>
  </TestQueryProvider>
)

const mount = async (element: ReactElement) => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = (next: ReactElement) =>
    act(async () => {
      root.render(next)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  await render(element)
  return { container, render }
}

const renderedKeysOf = (container: Element): string[] => {
  const keys = [...container.querySelectorAll('[data-speech-key]')].map(
    (element) => element.getAttribute('data-speech-key') ?? '',
  )
  return keys.filter((key, index) => keys.indexOf(key) === index)
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('speech keys in a rendered reply', () => {
  it('keys every sentence of a finished reply before the player opens, in core order', async () => {
    const { container } = await mount(markdownOf({ streaming: false }))

    expect(renderedKeysOf(container)).toEqual(speechSegmentsOf(REPLY).map((segment) => segment.key))
  })

  it('keeps the keys when the finished reply renders again with the same text', async () => {
    const { container, render } = await mount(markdownOf({ streaming: false }))
    await render(markdownOf({ streaming: false }))

    expect(renderedKeysOf(container).length).toBe(speechSegmentsOf(REPLY).length)
  })

  it('adds the keys once a streaming reply finishes', async () => {
    const { container, render } = await mount(markdownOf({ streaming: true }))
    expect(renderedKeysOf(container)).toEqual([])

    await render(markdownOf({ streaming: false }))

    expect(renderedKeysOf(container)).toEqual(speechSegmentsOf(REPLY).map((segment) => segment.key))
  })

  it('hands the same plugin list to every finished reply so the markdown memo holds', () => {
    expect(speechPluginsOf({ streaming: false })).toBe(speechPluginsOf({ streaming: false }))
    expect(speechPluginsOf({ streaming: true })).toEqual({})
  })
})
