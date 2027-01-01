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
  it('names the sandbox beside the host', () => {
    const group = only(browserGroupsOf([inSandbox({ action: 'click' })]))

    expect(group.title).toBe('localhost:3000 · sandbox')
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

    expect(only(browserGroupsOf([opened])).title).toBe('example.com · sandbox')
  })

  it('names the sandbox for a failed action that has only its tab id', () => {
    const failed = browser({ action: 'click', tabId: sandboxTab, state: ECallState.Failed })

    expect(only(browserGroupsOf([failed])).title).toBe('Browser · sandbox')
  })

  it('counts a sandbox call as running once the sandbox says it started', () => {
    const opening = browser({
      action: 'open',
      state: ECallState.Pending,
      liveOutput: STARTED_IN_SANDBOX,
    })

    const group = only(browserGroupsOf([opening]))

    expect(group.running).toBe(true)
    expect(group.title).toBe('Browser · sandbox')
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
      'Waiting for the browser',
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
