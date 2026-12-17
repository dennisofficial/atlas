import { describe, expect, test } from 'bun:test'
import { createPaneHandler, PANE_PATH, type PaneCommand } from '../pane-routes'

const rect = { x: 0, y: 0, width: 640, height: 480 }

function handler(seen: PaneCommand[]) {
  return createPaneHandler({
    pane: {
      send: async (command) => {
        seen.push(command)
        return { ok: true as const }
      },
    },
  })
}

const post = (body: unknown): Request =>
  new Request(`http://127.0.0.1:1${PANE_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

describe('pane route', () => {
  test('forwards a show command to the shell', async () => {
    const seen: PaneCommand[] = []
    const response = await handler(seen)(
      post({ kind: 'show', url: 'https://x.test', rect }),
      PANE_PATH,
    )
    expect(seen).toEqual([{ kind: 'show', url: 'https://x.test', rect }])
    expect(await response?.json()).toEqual({ ok: true })
  })

  test('carries the target a command belongs to, so each preview tab keeps its own view', async () => {
    const seen: PaneCommand[] = []
    await handler(seen)(
      post({
        kind: 'show',
        id: 'pane:thread-1:tab-2',
        url: 'https://x.test',
        rect,
      }),
      PANE_PATH,
    )
    await handler(seen)(post({ kind: 'hide', id: 'pane:thread-1:tab-2' }), PANE_PATH)
    expect(seen).toEqual([
      { kind: 'show', id: 'pane:thread-1:tab-2', url: 'https://x.test', rect },
      { kind: 'hide', id: 'pane:thread-1:tab-2' },
    ])
  })

  test('rejects a command it does not know', async () => {
    const seen: PaneCommand[] = []
    const response = await handler(seen)(post({ kind: 'explode' }), PANE_PATH)
    expect(response?.status).toBe(400)
    expect(seen).toEqual([])
  })

  test('rejects a rect that is not numbers', async () => {
    const seen: PaneCommand[] = []
    const response = await handler(seen)(
      post({ kind: 'setRect', rect: { x: 'a', y: 0, width: 1, height: 1 } }),
      PANE_PATH,
    )
    expect(response?.status).toBe(400)
    expect(seen).toEqual([])
  })

  test('carries the panel radius so the shell rounds the pane bottom', async () => {
    const seen: PaneCommand[] = []
    const response = await handler(seen)(
      post({ kind: 'show', url: 'https://x.test', rect, radius: 14 }),
      PANE_PATH,
    )
    expect(seen).toEqual([{ kind: 'show', url: 'https://x.test', rect, radius: 14 }])
    expect(response?.status).toBe(200)
  })

  test('rejects a radius that is not a nonnegative number', async () => {
    const seen: PaneCommand[] = []
    const response = await handler(seen)(post({ kind: 'setRect', rect, radius: -4 }), PANE_PATH)
    expect(response?.status).toBe(400)
    expect(seen).toEqual([])
  })

  test('answers only POST on its own path', async () => {
    const seen: PaneCommand[] = []
    const get = new Request(`http://127.0.0.1:1${PANE_PATH}`)
    expect((await handler(seen)(get, PANE_PATH))?.status).toBe(405)
    expect(await handler(seen)(post({ kind: 'hide' }), '/desktop/other')).toBeUndefined()
    expect(seen).toEqual([])
  })

  test('carries the saved history a reopened tab restores', async () => {
    const seen: PaneCommand[] = []
    const history = { entries: ['https://x.test/a', 'https://x.test/b'], index: 1 }
    const response = await handler(seen)(
      post({ kind: 'show', id: 'pane:s1:t1', url: 'https://x.test/b', rect, history }),
      PANE_PATH,
    )
    expect(response?.status).toBe(200)
    expect(seen).toEqual([
      { kind: 'show', id: 'pane:s1:t1', url: 'https://x.test/b', rect, history },
    ])
  })

  test('rejects a history index that names no entry', async () => {
    const seen: PaneCommand[] = []
    const response = await handler(seen)(
      post({
        kind: 'show',
        url: 'https://x.test/a',
        rect,
        history: { entries: ['https://x.test/a'], index: 1 },
      }),
      PANE_PATH,
    )
    expect(response?.status).toBe(400)
    expect(seen).toEqual([])
  })

  test('closes one tab and closes one session', async () => {
    const seen: PaneCommand[] = []
    await handler(seen)(post({ kind: 'close', id: 'pane:s1:t1' }), PANE_PATH)
    await handler(seen)(post({ kind: 'closeSession', sessionId: 's1' }), PANE_PATH)
    expect(seen).toEqual([
      { kind: 'close', id: 'pane:s1:t1' },
      { kind: 'closeSession', sessionId: 's1' },
    ])
  })

  test('carries an overlay and a focus for the native composition', async () => {
    const seen: PaneCommand[] = []
    await handler(seen)(post({ kind: 'overlay', open: true }), PANE_PATH)
    await handler(seen)(post({ kind: 'focus', id: 'pane:s1:t1' }), PANE_PATH)
    expect(seen).toEqual([
      { kind: 'overlay', open: true },
      { kind: 'focus', id: 'pane:s1:t1' },
    ])
  })

  test('rejects a close for a session it cannot name', async () => {
    const seen: PaneCommand[] = []
    const response = await handler(seen)(post({ kind: 'closeSession', sessionId: '' }), PANE_PATH)
    expect(response?.status).toBe(400)
    expect(seen).toEqual([])
  })

  test('forwards the profile a show names, and the default when it names none', async () => {
    const seen: PaneCommand[] = []
    const uuid = '3f7c1a0e-9b2d-4c5f-8a61-2de4c7b09f13'
    await handler(seen)(
      post({ kind: 'show', url: 'https://x.test', rect, profileId: uuid }),
      PANE_PATH,
    )
    await handler(seen)(
      post({ kind: 'show', url: 'https://x.test', rect, profileId: 'default' }),
      PANE_PATH,
    )
    await handler(seen)(post({ kind: 'show', url: 'https://x.test', rect }), PANE_PATH)
    expect(seen).toEqual([
      { kind: 'show', url: 'https://x.test', rect, profileId: uuid },
      { kind: 'show', url: 'https://x.test', rect, profileId: 'default' },
      { kind: 'show', url: 'https://x.test', rect },
    ])
  })

  test('rejects a profile that is not a lowercase uuid v4', async () => {
    const seen: PaneCommand[] = []
    const uuid = '3F7C1A0E-9B2D-4C5F-8A61-2DE4C7B09F13'
    const response = await handler(seen)(
      post({ kind: 'show', url: 'https://x.test', rect, profileId: uuid }),
      PANE_PATH,
    )
    expect(response?.status).toBe(400)
    await handler(seen)(
      post({ kind: 'show', url: 'https://x.test', rect, profileId: 'work' }),
      PANE_PATH,
    )
    expect(seen).toEqual([])
  })
})
