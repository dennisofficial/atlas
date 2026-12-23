import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { createPaneSync } from '../pane-sync'
import { fakeEnvironment, RECT, recorder, settle, slotAt, URL_A } from './pane-sync-harness'

describe('createPaneSync', () => {
  beforeAll(() => {
    registerDom()
  })

  afterAll(async () => {
    await unregisterDom()
  })

  it('shows the shell pane where the slot sits', () => {
    const { element } = slotAt(RECT)
    const { sent, send } = recorder()
    const { environment } = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment })
    expect(sent).toEqual([
      { kind: 'show', url: URL_A, rect: { x: 512, y: 64, width: 704, height: 832 } },
    ])
  })

  it('restores session history when a profile change replaces the native view', () => {
    const { element } = slotAt(RECT)
    const { sent, send } = recorder()
    const { environment } = fakeEnvironment()
    const history = { entries: ['https://example.org/', URL_A], index: 1 }
    const args = { element, id: 'pane:change:tab-1', url: URL_A, history, send, environment }
    createPaneSync({ ...args, profileId: 'default' }).stop()
    const profileId = crypto.randomUUID()
    createPaneSync({ ...args, profileId })
    expect(sent.at(-1)).toMatchObject({ kind: 'show', profileId, history })
  })

  it('says nothing while the slot is zero sized', () => {
    const { element } = slotAt({ left: 0, top: 0, width: 0, height: 0 })
    const { sent, send } = recorder()
    const { environment } = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment })
    expect(sent).toEqual([])
  })

  it('sends one setRect per frame, carrying the latest rect', async () => {
    const { element, place } = slotAt(RECT)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    place({ left: 512, top: 64, width: 600, height: 800 })
    fake.resize()
    place({ left: 512, top: 64, width: 500, height: 700 })
    fake.resize()
    expect(fake.frameCount()).toBe(1)
    fake.paint()
    await settle()
    expect(sent.at(-1)).toEqual({
      kind: 'setRect',
      rect: { x: 512, y: 64, width: 500, height: 700 },
    })
    expect(sent.filter((command) => command.kind === 'setRect')).toHaveLength(1)
  })

  it('stays quiet when the slot is remeasured onto the same rect', () => {
    const { element } = slotAt(RECT)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    fake.resize()
    fake.paint()
    expect(fake.frameCount()).toBe(0)
    expect(sent).toHaveLength(1)
  })

  it('clips the pane to the rounded bottom corner of the card that holds it', () => {
    const { element } = slotAt(RECT)
    const card = document.createElement('div')
    card.style.overflow = 'hidden'
    card.style.overflowY = 'hidden'
    card.style.borderBottomLeftRadius = '14px'
    card.append(element)
    document.body.append(card)
    const { sent, send } = recorder()
    createPaneSync({ element, url: URL_A, send, environment: fakeEnvironment().environment })
    expect(sent).toEqual([
      { kind: 'show', url: URL_A, rect: { x: 512, y: 64, width: 704, height: 832 }, radius: 14 },
    ])
  })

  it('sends a new radius when the card changes without moving the slot', async () => {
    const { element } = slotAt(RECT)
    const card = document.createElement('div')
    card.style.overflow = 'hidden'
    card.style.overflowY = 'hidden'
    card.style.borderBottomLeftRadius = '14px'
    card.append(element)
    document.body.append(card)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    card.style.borderBottomLeftRadius = '6px'
    fake.resize()
    fake.paint()
    await settle()
    expect(sent.at(-1)).toEqual({
      kind: 'setRect',
      rect: { x: 512, y: 64, width: 704, height: 832 },
      radius: 6,
    })
  })

  it('follows a scrolled panel by remeasuring on scroll', async () => {
    const { element, place } = slotAt(RECT)
    const fake = fakeEnvironment()
    const { sent, send } = recorder()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    place({ left: 512, top: 4, width: 704, height: 832 })
    fake.emit('scroll')
    fake.paint()
    await settle()
    expect(sent.at(-1)).toEqual({
      kind: 'setRect',
      rect: { x: 512, y: 4, width: 704, height: 832 },
    })
  })

  it('hides the pane when the slot unmounts', async () => {
    const { element } = slotAt(RECT)
    const { sent, send } = recorder()
    const { environment } = fakeEnvironment()
    const sync = createPaneSync({ element, url: URL_A, send, environment })
    sync.stop()
    await settle()
    expect(sent.at(-1)).toEqual({ kind: 'hide' })
  })

  it('hides the pane when the slot loses its box, and shows it again when the box returns', async () => {
    const { element, place } = slotAt(RECT)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    const sync = createPaneSync({
      element,
      id: 'pane:lost-box:tab-1',
      url: URL_A,
      send,
      environment: fake.environment,
    })
    place({ left: 0, top: 0, width: 0, height: 0 })
    fake.resize()
    fake.paint()
    await settle()
    expect(sent.at(-1)).toEqual({ kind: 'hide' })
    place(RECT)
    fake.resize()
    await settle()
    expect(sent.at(-1)).toEqual({
      kind: 'show',
      url: URL_A,
      rect: { x: 512, y: 64, width: 704, height: 832 },
    })
    sync.stop()
  })

  it('observes nothing once stopped', async () => {
    const { element } = slotAt(RECT)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    const sync = createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    const before = sent.length
    sync.stop()
    fake.resize()
    fake.mutate()
    fake.paint()
    await settle()
    expect(sent.slice(before)).toEqual([{ kind: 'hide' }])
    expect(fake.watcherCount()).toBe(0)
  })
})
