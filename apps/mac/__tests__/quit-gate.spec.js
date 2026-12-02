import { describe, expect, test } from 'bun:test'

import { createQuitGate, QUIT_REQUEST } from '../quit-gate.js'

const fakeEvent = () => {
  const event = { prevented: 0, preventDefault: () => (event.prevented += 1) }
  return event
}

const fakeWindow = () => {
  const sent = []
  const win = {
    destroyed: false,
    hidden: 0,
    sent,
    isDestroyed: () => win.destroyed,
    hide: () => (win.hidden += 1),
  }
  win.webContents = {
    send: (channel, payload) => sent.push([channel, payload]),
  }
  return win
}

const harness = () => {
  const win = fakeWindow()
  const reveals = []
  const cleanups = []
  const quits = []
  const gate = createQuitGate({
    app: { quit: () => quits.push('quit') },
    currentWindow: () => win,
    reveal: (target) => reveals.push(target),
    cleanup: () => cleanups.push('cleanup'),
  })
  return { win, reveals, cleanups, quits, gate }
}

describe('createQuitGate asks once and quits once', () => {
  test('gives a repeated request the pending id and owner', () => {
    const { win, gate } = harness()
    expect(gate.request()).toBe(true)
    expect(gate.request()).toBe(true)
    expect(win.sent).toHaveLength(2)
    expect(win.sent[0][0]).toBe(QUIT_REQUEST)
    expect(win.sent[0][1]).toEqual(win.sent[1][1])
    expect(gate.pendingRequestId()).toBe(win.sent[0][1].requestId)
  })

  test('keeps running when the confirmation is refused', () => {
    const { win, gate, quits, cleanups } = harness()
    gate.request()
    const [{ requestId }] = win.sent.map(([, payload]) => payload)
    expect(gate.answer({ requestId, approved: false, sender: win.webContents, win })).toBe(false)
    expect(quits).toEqual([])
    expect(cleanups).toEqual([])
    expect(gate.isPending()).toBe(false)
  })

  test('quits once and cleans up once when approved', () => {
    const { win, gate, quits, cleanups } = harness()
    gate.request()
    const [{ requestId }] = win.sent.map(([, payload]) => payload)
    expect(gate.answer({ requestId, approved: true, sender: win.webContents, win })).toBe(true)
    expect(quits).toEqual(['quit'])
    const allowed = fakeEvent()
    expect(gate.beforeQuit(allowed)).toBe(true)
    expect(gate.beforeQuit(allowed)).toBe(true)
    expect(allowed.prevented).toBe(0)
    expect(cleanups).toEqual(['cleanup'])
  })

  test('blocks a quit that nobody approved and asks the window', () => {
    const { win, gate, quits } = harness()
    const event = fakeEvent()
    expect(gate.beforeQuit(event)).toBe(false)
    expect(event.prevented).toBe(1)
    expect(quits).toEqual([])
    expect(win.sent[0][1]).toEqual({ requestId: 1 })
  })

  test('ignores an answer from another sender, window or request', () => {
    const { win, gate, quits } = harness()
    gate.request()
    const [{ requestId }] = win.sent.map(([, payload]) => payload)
    const other = fakeWindow()
    expect(gate.answer({ requestId, approved: true, sender: other.webContents, win })).toBe(false)
    expect(gate.answer({ requestId, approved: true, sender: win.webContents, win: other })).toBe(
      false,
    )
    expect(
      gate.answer({ requestId: requestId + 1, approved: true, sender: win.webContents, win }),
    ).toBe(false)
    expect(quits).toEqual([])
    expect(gate.isPending()).toBe(true)
  })

  test('replays the pending request only to the window that owns it', () => {
    const { win, gate } = harness()
    gate.request()
    const other = fakeWindow()
    expect(gate.replay(other)).toBe(false)
    expect(gate.replay(win)).toBe(true)
    expect(win.sent).toHaveLength(2)
    expect(win.sent[1][1]).toEqual({ requestId: 1 })
  })

  test('replaces a pending request whose window is gone', () => {
    const win = fakeWindow()
    const next = fakeWindow()
    let current = win
    const gate = createQuitGate({
      app: { quit: () => undefined },
      currentWindow: () => current,
    })
    gate.request()
    win.destroyed = true
    current = next
    expect(gate.request()).toBe(true)
    expect(next.sent).toEqual([[QUIT_REQUEST, { requestId: 2 }]])
  })
})

describe('createQuitGate window close', () => {
  test('hides the window instead of destroying it before approval', () => {
    const { win, gate } = harness()
    const event = fakeEvent()
    expect(gate.closeWindow({ event, win })).toBe(false)
    expect(event.prevented).toBe(1)
    expect(win.hidden).toBe(1)
  })

  test('lets an approved quit close the window', () => {
    const { win, gate } = harness()
    gate.allowQuit()
    const event = fakeEvent()
    expect(gate.closeWindow({ event, win })).toBe(true)
    expect(event.prevented).toBe(0)
    expect(win.hidden).toBe(0)
  })

  test('treats an explicit restart as an approved quit', () => {
    const { gate } = harness()
    gate.allowQuit()
    expect(gate.allowsClose()).toBe(true)
    expect(gate.beforeQuit(fakeEvent())).toBe(true)
  })
})
