import { describe, expect, it } from 'bun:test'

import { ECallState } from '@dltech/atlas-tool-view'
import { browserGroupsOf } from '../browser-groups'
import { browser, only } from './browser-groups.fixture'

const sandboxTab = 'sbx-a1b2c3'

const STARTED_IN_SANDBOX = JSON.stringify({ place: 'sandbox' })

const inSandbox = (args: { action: string; host?: string }) =>
  browser({
    action: args.action,
    tabId: sandboxTab,
    output: {
      ok: true,
      message: 'done',
      tabId: sandboxTab,
      host: args.host ?? 'localhost:3000',
      place: 'sandbox',
    },
  })

describe('browser history grouping in the sandbox', () => {
  it('names the sandbox before the host, so a long host never cuts it off', () => {
    const group = only(browserGroupsOf([inSandbox({ action: 'click' })]))

    expect(group.title).toBe('Sandbox · localhost:3000')
    expect(group.actions[0]?.label).toBe('Clicked')
  })

  it('names the sandbox for an open that fell back to it', () => {
    const opened = browser({
      action: 'open',
      output: {
        ok: true,
        message: 'Now on Example',
        tabId: sandboxTab,
        host: 'example.com',
        place: 'sandbox',
      },
    })

    expect(only(browserGroupsOf([opened])).title).toBe('Sandbox · example.com')
  })

  it('names the sandbox for a failed action that has only its tab id', () => {
    const failed = browser({ action: 'click', tabId: sandboxTab, state: ECallState.Failed })

    expect(only(browserGroupsOf([failed])).title).toBe('Sandbox browser')
  })

  it('counts a sandbox call as running once the sandbox says it started', () => {
    const opening = browser({
      action: 'open',
      state: ECallState.Pending,
      liveOutput: STARTED_IN_SANDBOX,
    })

    const group = only(browserGroupsOf([opening]))

    expect(group.running).toBe(true)
    expect(group.title).toBe('Sandbox browser')
    expect(group.actions[0]).toMatchObject({
      pending: false,
      running: true,
      label: 'Opening a tab',
    })
  })

  it('keeps a queued sandbox call waiting until it starts', () => {
    const running = browser({
      action: 'fill',
      tabId: sandboxTab,
      state: ECallState.Pending,
      liveOutput: STARTED_IN_SANDBOX,
    })
    const queued = browser({ action: 'click', tabId: sandboxTab, state: ECallState.Pending })

    const group = only(browserGroupsOf([running, queued]))

    expect(group.actions.map((row) => row.label)).toEqual([
      'Filling a field',
      'Waiting for the sandbox',
    ])
  })

  it('says nothing of the sandbox for a tab on the Mac', () => {
    const clicked = browser({
      action: 'click',
      tabId: 'tab-3',
      output: { ok: true, message: 'done', tabId: 'tab-3', host: 'x.test', place: 'mac' },
    })

    expect(only(browserGroupsOf([clicked])).title).toBe('x.test')
  })
})

describe('browser calls of different places', () => {
  const failedOpen = (args: { url: string; place?: string }) =>
    browser({ action: 'open', state: ECallState.Failed, ...args })

  const titlesOf = (calls: Parameters<typeof browserGroupsOf>[0]) =>
    browserGroupsOf(calls).map((group) => group.title)

  it('keeps a failed open on the Mac and one in the sandbox on their own cards', () => {
    const onMac = failedOpen({ url: 'https://example.com/', place: 'mac' })
    const inPod = failedOpen({ url: 'https://example.com/', place: 'sandbox' })

    expect(titlesOf([onMac, inPod])).toEqual(['Browser', 'Sandbox browser'])
    expect(titlesOf([inPod, onMac])).toEqual(['Sandbox browser', 'Browser'])
  })

  it('names the sandbox for a failed open of an address only the sandbox has', () => {
    expect(titlesOf([failedOpen({ url: 'http://localhost:3000/' })])).toEqual(['Sandbox browser'])
    expect(titlesOf([failedOpen({ url: 'https://example.com/' })])).toEqual(['Browser'])
    expect(titlesOf([failedOpen({ url: 'http://localhost:3000/', place: 'mac' })])).toEqual([
      'Browser',
    ])
  })

  it('names no sandbox for a local address that the Mac says it is opening', () => {
    const opening = browser({
      action: 'open',
      url: 'http://localhost:3000/',
      state: ECallState.Pending,
      liveOutput: JSON.stringify({ tabId: 'tab-7', host: 'localhost:3000' }),
    })

    expect(titlesOf([opening])).toEqual(['localhost:3000'])
  })

  it('believes the result over what the model asked for', () => {
    const opened = browser({
      action: 'open',
      place: 'sandbox',
      output: { ok: true, message: 'done', tabId: 'tab-2', host: 'x.test', place: 'mac' },
    })

    expect(titlesOf([opened])).toEqual(['x.test'])
  })
})

describe('an open that fell back because the Mac was away', () => {
  const fellBack = (args: { ok: boolean; macAway?: boolean }) =>
    browser({
      action: 'open',
      output: {
        ok: args.ok,
        message: 'done',
        tabId: sandboxTab,
        host: 'example.com',
        place: 'sandbox',
        ...(args.macAway === undefined ? {} : { macAway: args.macAway }),
      },
    })

  const labelOf = (call: ReturnType<typeof fellBack>) =>
    only(browserGroupsOf([call])).actions[0]?.label

  it('says why the tab is in the sandbox', () => {
    expect(labelOf(fellBack({ ok: true, macAway: true }))).toBe('Opened a tab, Mac away')
  })

  it('stays short enough to leave the title whole in a narrow terminal', () => {
    const narrowColumns = 56
    const group = only(browserGroupsOf([fellBack({ ok: true, macAway: true })]))
    const note = group.actions.at(-1)?.label ?? ''

    expect(group.title.length + note.length).toBeLessThanOrEqual(narrowColumns - 4)
  })

  it('says nothing of the Mac for an open that asked for the sandbox', () => {
    expect(labelOf(fellBack({ ok: true }))).toBe('Opened a tab')
  })

  it('keeps the failure wording when the sandbox open failed', () => {
    expect(labelOf(fellBack({ ok: false, macAway: true }))).toBe('Could not open a tab')
  })
})
