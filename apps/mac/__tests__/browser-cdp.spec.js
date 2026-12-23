import { describe, expect, test } from 'bun:test'

import { CDP_DOMAINS, answerDialog, cdpOf, cdpStateOf, detachCdp, sendCdp } from '../browser-cdp.js'
import { eventLogOf } from '../browser-cdp-events.js'
import { fakeContents, methodCallsOf } from './browser-action-fixture.js'

describe('the CDP session', () => {
  test('attaches once, enables the domains and auto-attaches child targets', async () => {
    const { contents, state } = fakeContents()
    await cdpOf(contents)
    await cdpOf(contents)
    expect(state.attachCalls).toBe(1)
    expect(cdpStateOf(contents)).toBe('attached')
    for (const method of CDP_DOMAINS) expect(methodCallsOf(state, method).length).toBe(1)
    expect(methodCallsOf(state, 'Target.setAutoAttach')[0].params).toEqual({
      autoAttach: true,
      waitForDebuggerOnStart: false,
      flatten: true,
    })
  })

  test('lets the page and its frames act focused without native focus', async () => {
    const { contents, state } = fakeContents()
    state.childSessions = ['S1']
    const record = await cdpOf(contents)
    await Promise.all([...record.childPrep.values()])
    const calls = methodCallsOf(state, 'Emulation.setFocusEmulationEnabled')
    expect(calls.map(({ params, sessionId }) => ({ params, sessionId }))).toEqual(
      expect.arrayContaining([
        { params: { enabled: true }, sessionId: undefined },
        { params: { enabled: true }, sessionId: 'S1' },
      ]),
    )
    expect(state.focused).toBe(0)
  })

  test('enables the domains and auto-attach on an attached iframe session', async () => {
    const { contents, state } = fakeContents()
    state.childSessions = ['S1']
    const record = await cdpOf(contents)
    await Promise.all([...record.childPrep.values()])
    expect(record.childSessions.has('S1')).toBe(true)
    const onChild = state.cdpCalls.filter((call) => call.sessionId === 'S1')
    for (const method of CDP_DOMAINS)
      expect(onChild.filter((call) => call.method === method).length).toBe(1)
    expect(onChild.filter((call) => call.method === 'Target.setAutoAttach').length).toBe(1)
  })

  test('enables Network on a worker session even though it has no Page domain', async () => {
    const { contents, state } = fakeContents()
    state.childSessions = ['W1']
    state.cdp = (call) =>
      call.sessionId === 'W1' && call.method === 'Page.enable'
        ? new Error("'Page.enable' wasn't found")
        : undefined
    const record = await cdpOf(contents)
    expect(await Promise.all([...record.childPrep.values()])).toEqual([true])
    const onWorker = state.cdpCalls.filter((call) => call.sessionId === 'W1')
    expect(onWorker.some((call) => call.method === 'Network.enable')).toBe(true)
  })

  test('sends a command to a child session with its session id', async () => {
    const { contents, state } = fakeContents()
    state.childSessions = ['S1']
    await cdpOf(contents)
    await sendCdp({ webContents: contents, method: 'Page.getFrameTree', sessionId: 'S1' })
    expect(state.cdpCalls.at(-1)).toEqual({
      method: 'Page.getFrameTree',
      params: {},
      sessionId: 'S1',
    })
  })

  test('reattaches after the debugger is detached', async () => {
    const { contents, state } = fakeContents()
    await cdpOf(contents)
    contents.debugger.detach()
    expect(cdpStateOf(contents)).toBe('detached')
    await cdpOf(contents)
    expect(state.attachCalls).toBe(2)
    expect(cdpStateOf(contents)).toBe('attached')
  })

  test('detaches on request and reports a detached state', async () => {
    const { contents, state } = fakeContents()
    await cdpOf(contents)
    detachCdp(contents)
    expect(state.detachCalls).toBe(1)
    expect(cdpStateOf(contents)).toBe('detached')
  })

  test('reports a tab that cannot be inspected', async () => {
    const { contents } = fakeContents()
    contents.debugger.attach = () => {
      throw new Error('Debugger is already attached to the target')
    }
    expect(cdpOf(contents)).rejects.toThrow('The page could not be inspected')
  })

  test('answers an open dialog through the page domain', async () => {
    const { contents, state } = fakeContents()
    await cdpOf(contents)
    const log = eventLogOf({ webContents: contents })
    expect(await answerDialog({ webContents: contents, accept: true, text: 'Dennis' })).toBe(true)
    expect(state.cdpCalls.at(-1).method).toBe('Page.handleJavaScriptDialog')
    expect(state.cdpCalls.at(-1).params).toEqual({ accept: true, promptText: 'Dennis' })
    expect(log.dialog()).toBe(null)
  })
})
