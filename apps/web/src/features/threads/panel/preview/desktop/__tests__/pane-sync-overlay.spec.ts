import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { createPaneSync } from '../pane-sync'
import { fakeEnvironment, RECT, settle, slotAt, URL_A } from './pane-sync-harness'

describe('createPaneSync', () => {
  beforeAll(() => {
    registerDom()
  })

  afterAll(async () => {
    await unregisterDom()
  })

  it('sends one overlay command per change the caller reports', async () => {
    const { element } = slotAt(RECT)
    const sent: unknown[] = []
    const sync = createPaneSync({
      element,
      id: 'pane:overlay:tab-1',
      url: URL_A,
      send: async (command) => {
        sent.push(command)
        return true
      },
      environment: fakeEnvironment().environment,
    })
    sync.setOverlay(true)
    sync.setOverlay(true)
    sync.setOverlay(false)
    await settle()
    expect(sent.filter((command) => (command as { kind: string }).kind === 'overlay')).toEqual([
      { kind: 'overlay', open: true },
      { kind: 'overlay', open: false },
    ])
  })

  it('never reports coverage with the old setObscured command', async () => {
    const { element, place } = slotAt(RECT)
    const sent: Array<{ kind: string }> = []
    const fake = fakeEnvironment()
    createPaneSync({
      element,
      id: 'pane:no-obscured:tab-1',
      url: URL_A,
      send: async (command) => {
        sent.push(command)
        return true
      },
      environment: fake.environment,
    })
    place({ left: 512, top: 64, width: 600, height: 800 })
    fake.resize()
    fake.mutate()
    fake.paint()
    await settle()
    expect(sent.map((command) => command.kind)).not.toContain('setObscured')
  })

  it('says nothing more about the overlay once stopped', async () => {
    const { element } = slotAt(RECT)
    const sent: Array<{ kind: string }> = []
    const sync = createPaneSync({
      element,
      id: 'pane:overlay-stop:tab-1',
      url: URL_A,
      send: async (command) => {
        sent.push(command)
        return true
      },
      environment: fakeEnvironment().environment,
    })
    sync.stop()
    sync.setOverlay(true)
    await settle()
    expect(sent.map((command) => command.kind)).toEqual(['show', 'hide'])
  })
})
