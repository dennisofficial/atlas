import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { createPaneSync } from '../pane-sync'
import { fakeEnvironment, recorder, settle, slotAt, URL_A } from './pane-sync-harness'

const LAPTOP = { width: 1440, height: 900 }
const SCALED = { left: 100, top: 80, width: 720, height: 450 }

describe('createPaneSync with a device viewport', () => {
  beforeAll(() => {
    registerDom()
  })

  afterAll(async () => {
    await unregisterDom()
  })

  it('shows a scaled slot with the viewport the page lays out at', () => {
    const { element } = slotAt(SCALED, LAPTOP)
    const { sent, send } = recorder()
    createPaneSync({ element, url: URL_A, send, environment: fakeEnvironment().environment })
    expect(sent).toEqual([
      {
        kind: 'show',
        url: URL_A,
        rect: { x: 100, y: 80, width: 720, height: 450 },
        viewport: LAPTOP,
      },
    ])
  })

  it('sends no viewport when the slot is drawn at its own size', () => {
    const { element } = slotAt(SCALED, { width: 720, height: 450 })
    const { sent, send } = recorder()
    createPaneSync({ element, url: URL_A, send, environment: fakeEnvironment().environment })
    expect(sent[0]).not.toHaveProperty('viewport')
  })

  it('follows a scale change that only moves the transform, not the slot layout', async () => {
    const { element, place } = slotAt(SCALED, LAPTOP)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    place({ left: 100, top: 80, width: 576, height: 360 })
    fake.mutate()
    fake.paint()
    await settle()
    expect(sent.at(-1)).toEqual({
      kind: 'setRect',
      rect: { x: 100, y: 80, width: 576, height: 360 },
      viewport: LAPTOP,
    })
  })

  it('drops the viewport when the slot returns to fitting the panel', async () => {
    const layout = { ...LAPTOP }
    const { element, place } = slotAt(SCALED, layout)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    layout.width = 800
    layout.height = 600
    place({ left: 0, top: 40, width: 800, height: 600 })
    fake.resize()
    fake.paint()
    await settle()
    expect(sent.at(-1)).toEqual({
      kind: 'setRect',
      rect: { x: 0, y: 40, width: 800, height: 600 },
    })
  })

  it('stays quiet across document changes that leave the slot where it is', async () => {
    const { element } = slotAt(SCALED, LAPTOP)
    const { sent, send } = recorder()
    const fake = fakeEnvironment()
    createPaneSync({ element, url: URL_A, send, environment: fake.environment })
    fake.mutate()
    fake.mutate()
    expect(fake.frameCount()).toBe(1)
    fake.paint()
    await settle()
    expect(sent).toHaveLength(1)
  })
})
