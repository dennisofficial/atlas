import { describe, expect, it } from 'bun:test'

import { ECallState } from '@dltech/atlas-tool-view'
import { browserGroupsOf } from '../browser-groups'
import { activity, browser, only, settled } from './browser-groups.fixture'

describe('browser history grouping of an open', () => {
  it('words an open and groups it with the calls it makes on the tab it opened', () => {
    const opened = browser({
      action: 'open',
      output: { ok: true, message: 'Now on Inbox', tabId: 'tab-7', host: 'mail.test' },
    })
    const snapshot = settled({ action: 'snapshot', tabId: 'tab-7' })
    const running = browser({
      action: 'open',
      state: ECallState.Pending,
      liveOutput: activity({ tabId: 'tab-8' }),
    })
    const failed = browser({ action: 'open', output: { ok: false, message: 'no window' } })

    const group = only(browserGroupsOf([opened, snapshot]))

    expect(group.tabId).toBe('tab-7')
    expect(group.actions.map((row) => row.label)).toEqual(['Opened a tab', 'Read the page'])
    expect(browserGroupsOf([running])[0]?.actions[0]?.label).toBe('Opening a tab')
    expect(browserGroupsOf([failed])[0]?.actions[0]?.label).toBe('Could not open a tab')
  })

  it('splits an open from the calls on the tab that was already open', () => {
    const open = browser({
      action: 'open',
      output: { ok: true, message: 'Now on Inbox', tabId: 'tab-7', host: 'mail.test' },
    })
    const other = settled({ action: 'click', tabId: 'tab-1' })

    const groups = browserGroupsOf([open, other])

    expect(groups).toHaveLength(2)
    expect(groups[0]?.tabId).toBe('tab-7')
    expect(groups[1]?.tabId).toBe('tab-1')
  })
})
