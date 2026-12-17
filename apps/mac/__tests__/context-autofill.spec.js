import { describe, expect, test } from 'bun:test'

import { poppedUp } from './electron-mock.js'

const { attachContextMenu } = await import('../window-chrome.js')

function attach({ win } = {}) {
  const handlers = {}
  const contents = {
    on: (name, handler) => {
      handlers[name] = handler
    },
    copyImageAt: () => undefined,
    replaceMisspelling: () => undefined,
    session: { addWordToSpellCheckerDictionary: () => undefined },
  }
  attachContextMenu({ win, contents })
  return (params) => handlers['context-menu']({}, params)
}

const aliveWindow = { isDestroyed: () => false }
const frame = { routingId: 1, processId: 2 }

describe('attachContextMenu AutoFill', () => {
  test('carries the editable field frame so macOS offers AutoFill', () => {
    poppedUp.length = 0
    const right = attach({ win: aliveWindow })
    right({ isEditable: true, frame, editFlags: {} })
    expect(poppedUp).toEqual([{ window: aliveWindow, frame }])
  })

  test('leaves the frame off a non-editable selection', () => {
    poppedUp.length = 0
    const right = attach({ win: aliveWindow })
    right({ isEditable: false, selectionText: 'hello', frame })
    expect(poppedUp).toEqual([{ window: aliveWindow }])
  })

  test('omits an editable frame that the page no longer holds', () => {
    poppedUp.length = 0
    const right = attach({ win: aliveWindow })
    right({ isEditable: true, frame: null, editFlags: {} })
    expect(poppedUp).toEqual([{ window: aliveWindow }])
  })

  test('keeps the presenting window when the frame is present', () => {
    poppedUp.length = 0
    const right = attach({})
    right({ isEditable: true, frame, editFlags: {} })
    expect(poppedUp).toEqual([{ frame }])
  })
})
