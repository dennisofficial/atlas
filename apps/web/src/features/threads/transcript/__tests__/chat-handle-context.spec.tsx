import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import type { ChatHandle } from '@dltech/atlas-ui/ai/chat'

import { revealSentenceOf, sentenceSelectorOf } from '../chat-handle-context'

type CenterArgs = { itemId: string; selector: string }

const handleOf = (args: { calls: CenterArgs[]; centered: boolean }): ChatHandle => ({
  centerWithinItem: (input: CenterArgs) => {
    args.calls.push(input)
    return args.centered
  },
})

const mount = (args: {
  itemId: string | null
  key: string
}): { element: Element; scrolls: number[] } => {
  document.body.innerHTML = ''
  const scrolls: number[] = []
  const item = document.createElement('div')
  if (args.itemId !== null) item.setAttribute('data-chat-item-id', args.itemId)
  const sentence = document.createElement('span')
  sentence.setAttribute('data-speech-key', args.key)
  sentence.scrollIntoView = () => scrolls.push(1)
  item.append(sentence)
  document.body.append(item)
  return { element: sentence, scrolls }
}

beforeAll(() => {
  registerDom()
})

afterAll(async () => {
  await unregisterDom()
})

describe('sentenceSelectorOf', () => {
  it('escapes the key into a data-speech-key selector', () => {
    expect(sentenceSelectorOf('s:first#0')).toBe('[data-speech-key="s\\:first\\#0"]')
  })
})

describe('revealSentenceOf', () => {
  it('centres the sentence inside its chat item', () => {
    const calls: CenterArgs[] = []
    const handle = { current: handleOf({ calls, centered: true }) }
    const { element, scrolls } = mount({ itemId: 'evt_1', key: 's:first#0' })
    revealSentenceOf(handle)({ element, key: 's:first#0' })
    expect(calls).toEqual([{ itemId: 'evt_1', selector: '[data-speech-key="s\\:first\\#0"]' }])
    expect(scrolls).toEqual([])
  })

  it('falls back to scrollIntoView without a handle', () => {
    const { element, scrolls } = mount({ itemId: 'evt_1', key: 's:first#0' })
    revealSentenceOf(null)({ element, key: 's:first#0' })
    expect(scrolls).toEqual([1])
  })

  it('falls back to scrollIntoView when the chat handle is not mounted', () => {
    const { element, scrolls } = mount({ itemId: 'evt_1', key: 's:first#0' })
    revealSentenceOf({ current: null })({ element, key: 's:first#0' })
    expect(scrolls).toEqual([1])
  })

  it('falls back to scrollIntoView when the sentence is not inside a chat item', () => {
    const calls: CenterArgs[] = []
    const handle = { current: handleOf({ calls, centered: true }) }
    const { element, scrolls } = mount({ itemId: null, key: 's:first#0' })
    revealSentenceOf(handle)({ element, key: 's:first#0' })
    expect(calls).toEqual([])
    expect(scrolls).toEqual([1])
  })

  it('falls back to scrollIntoView when the chat cannot center the item', () => {
    const calls: CenterArgs[] = []
    const handle = { current: handleOf({ calls, centered: false }) }
    const { element, scrolls } = mount({ itemId: 'evt_1', key: 's:first#0' })
    revealSentenceOf(handle)({ element, key: 's:first#0' })
    expect(calls).toHaveLength(1)
    expect(scrolls).toEqual([1])
  })
})
