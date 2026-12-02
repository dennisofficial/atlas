import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { createPaneSync } from '../pane-sync'
import { deferred, fakeEnvironment, RECT, settle, slotAt, URL_A } from './pane-sync-harness'

describe('createPaneSync', () => {
  beforeAll(() => {
    registerDom()
  })

  afterAll(async () => {
    await unregisterDom()
  })

  it('keeps a navigate made behind a pending show', async () => {
    const { element } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const sync = createPaneSync({
      element,
      id: 'pane:lossy:tab-1',
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    sync.apply('https://example.com/b')
    await settleSender()
    expect(sent).toEqual([
      { kind: 'show', url: URL_A, rect: { x: 512, y: 64, width: 704, height: 832 } },
      { kind: 'navigate', url: 'https://example.com/b' },
    ])
  })

  it('never replaces one effectful command with the next', async () => {
    const { element } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const sync = createPaneSync({
      element,
      id: 'pane:effectful:tab-1',
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    sync.apply('https://example.com/b')
    sync.apply('https://example.com/c')
    await settleSender()
    expect(sent.filter((command) => command.kind === 'navigate')).toEqual([
      { kind: 'navigate', url: 'https://example.com/b' },
      { kind: 'navigate', url: 'https://example.com/c' },
    ])
  })

  it('delivers both a navigate and a resize that arrive while a command is in flight', async () => {
    const { element, place } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const fake = fakeEnvironment()
    const sync = createPaneSync({
      element,
      id: 'pane:mixed:tab-1',
      url: URL_A,
      send,
      environment: fake.environment,
    })
    sync.apply('https://example.com/b')
    place({ left: 512, top: 64, width: 500, height: 700 })
    fake.resize()
    fake.paint()
    await settleSender()
    await settle()
    expect(sent.map((command) => command.kind)).toEqual(['show', 'navigate', 'setRect'])
    expect(sent.at(-1)).toEqual({
      kind: 'setRect',
      rect: { x: 512, y: 64, width: 500, height: 700 },
    })
  })

  it('coalesces successive geometry updates into the latest one', async () => {
    const { element, place } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const fake = fakeEnvironment()
    createPaneSync({
      element,
      id: 'pane:geometry:tab-1',
      url: URL_A,
      send,
      environment: fake.environment,
    })
    place({ left: 512, top: 64, width: 600, height: 800 })
    fake.resize()
    fake.paint()
    place({ left: 512, top: 64, width: 500, height: 700 })
    fake.resize()
    fake.paint()
    await settleSender()
    expect(sent.map((command) => command.kind)).toEqual(['show', 'setRect'])
    expect(sent.at(-1)).toEqual({
      kind: 'setRect',
      rect: { x: 512, y: 64, width: 500, height: 700 },
    })
  })
})
