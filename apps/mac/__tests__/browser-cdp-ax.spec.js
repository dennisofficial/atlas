import { describe, expect, test } from 'bun:test'

import { axFrameOf } from '../browser-cdp-ax.js'
import { ITEM_CAP } from '../browser-cdp-ax-lines.js'
import { frameStateOf } from '../browser-cdp-frames.js'
import { axTree, fakeContents } from './browser-action-fixture.js'

describe('the snapshot cap', () => {
  test('stops collecting items at the cap on a very large page', async () => {
    const fake = fakeContents()
    fake.state.ax = axTree([
      {
        role: 'RootWebArea',
        name: 'Big',
        backend: 1,
        children: Array.from({ length: ITEM_CAP + 500 }, (_, index) => ({
          role: 'button',
          name: `Button ${index}`,
          backend: index + 2,
        })),
      },
    ])
    const frameState = await frameStateOf({ webContents: fake.contents })
    const built = await axFrameOf({ frameState, frameId: 'F1' })
    expect(built.items.length).toBe(ITEM_CAP)
    expect(built.items.at(-1).line).toContain(`Button ${ITEM_CAP - 1}`)
  })
})
