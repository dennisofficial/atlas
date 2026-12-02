import { describe, expect, test } from 'bun:test'

import { createPaneHandler, PANE_PATH, type PaneCommand } from '../pane-routes'

const id = 'pane:s1:tab-1'
const accepted: PaneCommand[] = [
  { kind: 'reloadIgnoringCache', id },
  { kind: 'zoom', id, direction: 'in' },
  { kind: 'zoom', id, direction: 'out' },
  { kind: 'zoom', id, direction: 'reset' },
  { kind: 'find', id, text: 'needle', forward: true, next: false },
  { kind: 'stopFind', id },
]
const rejected = [
  { kind: 'zoom', id, direction: 'sideways' },
  { kind: 'find', id, text: '', forward: true, next: false },
  { kind: 'find', id, text: 'needle', forward: 'yes', next: false },
  { kind: 'find', id, text: 'needle', forward: true },
]

const post = (command: unknown) =>
  new Request(`http://localhost${PANE_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(command),
  })

describe('browser shortcuts through the host HTTP adapter', () => {
  test.each(accepted)('forwards $kind unchanged', async (command) => {
    const seen: PaneCommand[] = []
    const handle = createPaneHandler({
      pane: {
        send: async (value) => {
          seen.push(value)
          return { ok: true }
        },
      },
    })
    const response = await handle(post(command), PANE_PATH)
    expect(response?.status).toBe(200)
    expect(seen).toEqual([command])
  })

  test.each(rejected)('rejects an invalid $kind command', async (command) => {
    let sent = false
    const handle = createPaneHandler({
      pane: {
        send: async () => {
          sent = true
          return { ok: true }
        },
      },
    })
    expect((await handle(post(command), PANE_PATH))?.status).toBe(400)
    expect(sent).toBe(false)
  })
})
