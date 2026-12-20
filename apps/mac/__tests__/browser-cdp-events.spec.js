import { describe, expect, test } from 'bun:test'

import { CONSOLE_LIMIT, NETWORK_LIMIT, eventLogOf, noteCdpEvent } from '../browser-cdp-events.js'
import { fakeContents } from './browser-action-fixture.js'

const consoleOf = (webContents, text) =>
  noteCdpEvent({
    webContents,
    method: 'Runtime.consoleAPICalled',
    params: { type: 'error', args: [{ type: 'string', value: text }] },
    sessionId: undefined,
  })

const requestOf = (webContents, requestId, url) =>
  noteCdpEvent({
    webContents,
    method: 'Network.requestWillBeSent',
    params: { requestId, type: 'Fetch', request: { method: 'POST', url } },
    sessionId: undefined,
  })

describe('the console buffer', () => {
  test('keeps console messages, log entries and uncaught exceptions in order', async () => {
    const { contents } = fakeContents()
    const log = eventLogOf({ webContents: contents })
    consoleOf(contents, 'first')
    noteCdpEvent({
      webContents: contents,
      method: 'Runtime.exceptionThrown',
      params: {
        exceptionDetails: { text: 'Uncaught', exception: { description: 'TypeError: x' } },
      },
      sessionId: undefined,
    })
    noteCdpEvent({
      webContents: contents,
      method: 'Log.entryAdded',
      params: {
        entry: { level: 'warning', text: 'A log line', url: 'https://a.test', lineNumber: 3 },
      },
      sessionId: undefined,
    })
    const entries = log.consoleSince(0)
    expect(entries.map((entry) => entry.kind)).toEqual(['console', 'exception', 'log'])
    expect(entries[1].level).toBe('error')
    expect(entries[1].text).toBe('TypeError: x')
    expect(entries[2]).toMatchObject({ level: 'warning', text: 'A log line', line: 3 })
  })

  test('reports only what arrived after a marker', async () => {
    const { contents } = fakeContents()
    const log = eventLogOf({ webContents: contents })
    consoleOf(contents, 'before')
    const marker = log.mark()
    consoleOf(contents, 'after')
    expect(log.consoleSince(marker).map((entry) => entry.text)).toEqual(['after'])
    expect(log.consoleSince(0).map((entry) => entry.text)).toEqual(['before', 'after'])
  })

  test('caps the buffer and can be cleared', async () => {
    const { contents } = fakeContents()
    const log = eventLogOf({ webContents: contents })
    for (let index = 0; index < CONSOLE_LIMIT + 20; index += 1) consoleOf(contents, `line ${index}`)
    expect(log.consoleSince(0).length).toBe(CONSOLE_LIMIT)
    expect(log.consoleSince(0).at(-1).text).toBe(`line ${CONSOLE_LIMIT + 19}`)
    log.clearConsole()
    expect(log.consoleSince(0)).toEqual([])
  })
})

describe('the network buffer', () => {
  test('records a request, its status and its failure', async () => {
    const { contents } = fakeContents()
    const log = eventLogOf({ webContents: contents })
    requestOf(contents, 'r1', 'https://a.test/one')
    noteCdpEvent({
      webContents: contents,
      method: 'Network.responseReceived',
      params: { requestId: 'r1', response: { status: 500 } },
    })
    requestOf(contents, 'r2', 'https://a.test/two')
    noteCdpEvent({
      webContents: contents,
      method: 'Network.loadingFailed',
      params: { requestId: 'r2', errorText: 'net::ERR_FAILED' },
    })
    const [one, two] = log.networkSince(0)
    expect(one).toMatchObject({
      method: 'POST',
      url: 'https://a.test/one',
      type: 'Fetch',
      status: 500,
    })
    expect(two).toMatchObject({ url: 'https://a.test/two', failure: 'net::ERR_FAILED' })
    expect(two.status).toBe(0)
    expect(two.endTime).toBeGreaterThan(0)
  })

  test('filters by the marker of when the request started', async () => {
    const { contents } = fakeContents()
    const log = eventLogOf({ webContents: contents })
    requestOf(contents, 'r1', 'https://a.test/one')
    const marker = log.mark()
    requestOf(contents, 'r2', 'https://a.test/two')
    expect(log.networkSince(marker).map((entry) => entry.requestId)).toEqual(['r2'])
  })

  test('ignores a response for a request it never saw and caps the buffer', async () => {
    const { contents } = fakeContents()
    const log = eventLogOf({ webContents: contents })
    noteCdpEvent({
      webContents: contents,
      method: 'Network.responseReceived',
      params: { requestId: 'ghost', response: { status: 200 } },
    })
    expect(log.networkSince(0)).toEqual([])
    for (let index = 0; index < NETWORK_LIMIT + 10; index += 1)
      requestOf(contents, `r${index}`, `https://a.test/${index}`)
    expect(log.networkSince(0).length).toBe(NETWORK_LIMIT)
  })
})

describe('the dialog hook', () => {
  test('tracks an opening and closing dialog and notifies subscribers', async () => {
    const { contents } = fakeContents()
    const log = eventLogOf({ webContents: contents })
    const seen = []
    const unsubscribe = log.subscribe((event) => seen.push(event.method))
    noteCdpEvent({
      webContents: contents,
      method: 'Page.javascriptDialogOpening',
      params: { type: 'confirm', message: 'Sure?', defaultPrompt: '' },
    })
    expect(log.dialog()).toMatchObject({ open: true, type: 'confirm', message: 'Sure?' })
    noteCdpEvent({
      webContents: contents,
      method: 'Page.javascriptDialogClosed',
      params: { result: false },
    })
    expect(log.dialog()).toBe(null)
    expect(seen).toEqual(['Page.javascriptDialogOpening', 'Page.javascriptDialogClosed'])
    unsubscribe()
    noteCdpEvent({
      webContents: contents,
      method: 'Page.javascriptDialogOpening',
      params: { type: 'alert', message: 'Hi' },
    })
    expect(seen.length).toBe(2)
  })
})
