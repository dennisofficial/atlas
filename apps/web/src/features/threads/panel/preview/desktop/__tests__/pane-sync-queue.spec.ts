import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { createPaneSync } from '../pane-sync'
import {
  deferred,
  fakeEnvironment,
  orderedSender,
  recorder,
  RECT,
  settle,
  slotAt,
  URL_A,
} from './pane-sync-harness'

describe('createPaneSync', () => {
  beforeAll(() => {
    registerDom()
  })

  afterAll(async () => {
    await unregisterDom()
  })

  it('keeps one command in flight and sends the latest after it settles', async () => {
    const { element, place } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const fake = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    place({ left: 512, top: 64, width: 600, height: 800 })
    fake.resize()
    fake.paint()
    place({ left: 512, top: 64, width: 500, height: 700 })
    fake.resize()
    fake.paint()
    expect(sent).toEqual([
      { kind: 'show', url: URL_A, rect: { x: 512, y: 64, width: 704, height: 832 } },
    ])
    await settleSender()
    expect(sent).toEqual([
      { kind: 'show', url: URL_A, rect: { x: 512, y: 64, width: 704, height: 832 } },
      { kind: 'setRect', rect: { x: 512, y: 64, width: 500, height: 700 } },
    ])
  })

  it('replaces the view without hiding it first', async () => {
    const { element } = slotAt(RECT)
    const { sent, send, releaseFirst } = orderedSender()
    const id = 'pane:switch:tab-1'
    const sync = createPaneSync({
      element,
      id,
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    await settle()
    sync.stop()

    const replacement = slotAt(RECT)
    createPaneSync({
      element: replacement.element,
      id,
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    releaseFirst()
    await settle()
    await settle()
    await settle()

    expect(sent.map((command) => command.kind)).toEqual(['show', 'show'])
  })

  it('never delivers a hide the replacement for the same target already superseded', async () => {
    const { element } = slotAt(RECT)
    const { sent, send, releaseFirst } = orderedSender()
    const id = 'pane:stale-hide:tab-1'
    const sync = createPaneSync({
      element,
      id,
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    await settle()
    sync.stop()
    await settle()

    const replacement = slotAt(RECT)
    createPaneSync({
      element: replacement.element,
      id,
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    releaseFirst()
    await settle()
    await settle()
    await settle()

    expect(sent.map((command) => command.kind)).toEqual(['show', 'show'])
  })

  it('hides the pane when the slot really goes away', async () => {
    const { element } = slotAt(RECT)
    const { sent, send } = recorder()
    const sync = createPaneSync({
      element,
      id: 'pane:collapse-only:tab-1',
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    sync.stop()
    await settle()
    expect(sent.map((command) => command.kind)).toEqual(['show', 'hide'])
  })

  it('still hides after a command is left in flight', async () => {
    const { element } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const { environment } = fakeEnvironment()
    const sync = createPaneSync({ element, url: URL_A, send, environment })
    sync.stop()
    await settleSender()
    expect(sent.at(-1)).toEqual({ kind: 'hide' })
  })

  it('hides a pane whose rect was still queued when the slot went away', async () => {
    const { element, place } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const fake = fakeEnvironment()
    const sync = createPaneSync({
      element,
      id: 'pane:hide-behind-rect:tab-1',
      url: URL_A,
      send,
      environment: fake.environment,
    })
    place({ left: 512, top: 64, width: 600, height: 800 })
    fake.resize()
    fake.paint()
    sync.stop()
    await settleSender()
    expect(sent.at(-1)).toEqual({ kind: 'hide' })
  })

  it('hides a pane whose navigation was still queued when the slot went away', async () => {
    const { element } = slotAt(RECT)
    const { sent, send, settle: settleSender } = deferred()
    const sync = createPaneSync({
      element,
      id: 'pane:hide-behind-navigate:tab-1',
      url: URL_A,
      send,
      environment: fakeEnvironment().environment,
    })
    sync.apply('https://example.com/b')
    sync.stop()
    await settleSender()
    expect(sent.at(-1)).toEqual({ kind: 'hide' })
  })
})
