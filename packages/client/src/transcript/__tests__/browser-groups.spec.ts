import { describe, expect, it } from 'bun:test'

import { ECallState } from '../tool-runs'
import {
  browserGroupsOf,
  browserSegmentsOf,
  isBrowserCall,
  type BrowserGroup,
} from '../browser-groups'
import { aCall, aShell } from '../tools/__tests__/fixture'

const tab = 'tab-1'

const activity = (args: { tabId?: string; host?: string }) =>
  JSON.stringify({ tabId: args.tabId ?? tab, host: args.host ?? 'dashboard.stripe.com' })

const browser = (args: {
  action: string
  tabId?: string
  output?: unknown
  state?: ECallState
  liveOutput?: string
  text?: string
}) => {
  const call = aCall({
    name: 'browser',
    input: {
      action: args.action,
      ...(args.tabId === undefined ? {} : { tabId: args.tabId }),
      ...(args.text === undefined ? {} : { text: args.text }),
    },
    output: args.output,
    ...(args.state === undefined ? {} : { state: args.state }),
  })
  return args.liveOutput === undefined ? call : { ...call, liveOutput: args.liveOutput }
}

const settled = (args: { action: string; tabId?: string; host?: string }) =>
  browser({
    action: args.action,
    ...(args.tabId === undefined ? {} : { tabId: args.tabId }),
    output: { ok: true, message: 'done', tabId: args.tabId ?? tab, host: args.host ?? 'x.test' },
  })

const only = (groups: readonly BrowserGroup[]): BrowserGroup => {
  const [group] = groups
  if (group === undefined) throw new Error('expected a browser group')
  return group
}

describe('browser history grouping', () => {
  it('makes one card of adjacent calls on one tab, named for its first call and its host', () => {
    const first = settled({ action: 'navigate' })
    const next = settled({ action: 'click' })

    const group = only(browserGroupsOf([first, next]))

    expect(group.key).toBe(first.callId)
    expect(group.tabId).toBe(tab)
    expect(group.title).toBe('x.test')
    expect(group.actions.map((row) => row.callId)).toEqual([first.callId, next.callId])
    expect(group.running).toBe(false)
    expect(group.failed).toBe(false)
  })

  it('keeps the card identity but follows a navigation to a new host', () => {
    const first = settled({ action: 'tabs', host: 'old.example' })
    const next = settled({ action: 'navigate', tabId: tab, host: 'next.example' })
    const group = only(browserGroupsOf([first, next]))
    expect(group.title).toBe('next.example')
    expect(group.key).toBe(first.callId)
    expect(group.actions.every((row) => !row.pending)).toBe(true)
  })

  it('splits on unrelated work and on another tab', () => {
    const open = settled({ action: 'navigate' })
    const click = settled({ action: 'click' })
    const other = settled({ action: 'inspect', tabId: 'tab-2' })
    const groups = browserGroupsOf([open, click, aShell({ command: 'bun test' }), other])

    expect(groups).toHaveLength(2)
    expect(groups[0]?.actions).toHaveLength(2)
    expect(groups[1]?.tabId).toBe('tab-2')
    expect(groups[0]?.key).toBe(open.callId)
    expect(groups[1]?.key).toBe(other.callId)
  })

  it('interleaves with ordinary calls without listing a browser call twice', () => {
    const run = shellCall()
    const click = settled({ action: 'click' })
    const inspect = settled({ action: 'inspect' })
    const calls = [run, click, inspect]

    const segments = browserSegmentsOf(calls)

    expect(segments.map((segment) => segment.kind)).toEqual(['calls', 'browser'])
    const rowed = segments.flatMap((segment) =>
      segment.kind === 'calls'
        ? segment.calls.map((call) => call.callId)
        : segment.group.actions.map((row) => row.callId),
    )
    expect(rowed).toEqual([run.callId, click.callId, inspect.callId])
    expect(new Set(rowed).size).toBe(rowed.length)
  })

  it('cuts the browser card where the unrelated call fell, not at the end', () => {
    const first = settled({ action: 'navigate' })
    const run = shellCall()
    const last = settled({ action: 'click' })

    const segments = browserSegmentsOf([first, run, last])

    expect(segments.map((segment) => segment.kind)).toEqual(['browser', 'calls', 'browser'])
    expect(segments[1]).toMatchObject({ calls: [{ callId: run.callId }] })
  })

  it('only counts a call as running once its activity confirms the work started', () => {
    const waiting = browser({ action: 'click', tabId: tab, state: ECallState.Pending })
    const started = browser({
      action: 'click',
      tabId: tab,
      state: ECallState.Pending,
      liveOutput: activity({}),
    })

    expect(browserGroupsOf([waiting])[0]?.running).toBe(false)
    expect(browserGroupsOf([waiting])[0]?.actions[0]?.pending).toBe(true)
    expect(browserGroupsOf([waiting])[0]?.actions[0]?.label).toBe('Waiting for the browser')

    const group = only(browserGroupsOf([started]))
    expect(group.running).toBe(true)
    expect(group.actions[0]).toMatchObject({ pending: false, running: true, label: 'Clicking' })
  })

  it('does not call a call that still waits on approval done', () => {
    const asking = browser({
      action: 'click',
      tabId: tab,
      state: ECallState.AwaitingApproval,
    })

    const row = only(browserGroupsOf([asking])).actions[0]

    expect(row).toMatchObject({ running: false, failed: false, label: 'Waiting for the browser' })
  })

  it('reads the activity out of the live output, with a trailing newline', () => {
    const started = browser({
      action: 'scroll',
      state: ECallState.Pending,
      liveOutput: `${activity({ host: 'second.test' })}\n`,
    })

    const group = only(browserGroupsOf([started]))

    expect(group.running).toBe(true)
    expect(group.tabId).toBe(tab)
    expect(group.title).toBe('second.test')
    expect(group.actions[0]?.label).toBe('Scrolling')
  })

  it('does not take malformed live output as confirmation', () => {
    const call = browser({
      action: 'click',
      state: ECallState.Pending,
      liveOutput: '{"tabId": "tab-1", "host": ',
    })

    expect(browserGroupsOf([call])[0]?.running).toBe(false)
  })

  it('stops every spinner when the transcript is no longer live', () => {
    const call = browser({
      action: 'click',
      state: ECallState.Pending,
      liveOutput: activity({}),
    })

    const group = only(browserGroupsOf([call], { active: false }))

    expect(group.running).toBe(false)
    expect(group.actions[0]).toMatchObject({ running: false, label: 'Did not finish' })
  })

  it('derives failure from the result rather than a string in the message', () => {
    const refused = browser({
      action: 'click',
      tabId: tab,
      output: { ok: false, message: 'The browser is not available.' },
    })
    const errored = browser({ action: 'click', tabId: tab, state: ECallState.Failed })
    const denied = browser({ action: 'click', tabId: tab, state: ECallState.Denied })

    expect(browserGroupsOf([refused])[0]?.failed).toBe(true)
    expect(browserGroupsOf([errored])[0]?.failed).toBe(true)
    expect(browserGroupsOf([denied])[0]?.failed).toBe(true)
    expect(browserGroupsOf([refused])[0]?.running).toBe(false)
    expect(browserGroupsOf([refused])[0]?.actions[0]?.label).toBe('Could not click')
    expect(browserGroupsOf([denied])[0]?.actions[0]?.label).toBe('Could not click')
  })

  it('keeps typed text and query strings out of labels and titles', () => {
    const call = browser({
      action: 'type',
      tabId: tab,
      text: 'hunter2-secret',
      state: ECallState.Pending,
      liveOutput: activity({ host: 'bank.test' }),
    })

    const group = only(browserGroupsOf([call]))
    const drawn = [group.title, ...group.actions.map((row) => row.label)].join(' ')

    expect(drawn).not.toContain('hunter2')
    expect(drawn).not.toContain('?')
    expect(group.actions[0]?.label).toBe('Typing')
  })

  it('recognises the browser tool by name only', () => {
    expect(isBrowserCall(settled({ action: 'click' }))).toBe(true)
    expect(isBrowserCall(aShell({ command: 'agent-browser open' }))).toBe(false)
  })

  it('keeps a group of one, because one screenshot on a tab is still that tab', () => {
    const shot = settled({ action: 'screenshot' })
    const group = only(browserGroupsOf([shot]))

    expect(group.actions).toHaveLength(1)
    expect(group.title).toBe('x.test')
  })

  it('words a snapshot, a fill and a select', () => {
    const snapshot = settled({ action: 'snapshot' })
    const fill = settled({ action: 'fill' })
    const select = settled({ action: 'select' })
    const running = browser({
      action: 'fill',
      state: ECallState.Pending,
      liveOutput: activity({}),
    })
    const failed = browser({
      action: 'select',
      tabId: tab,
      output: { ok: false, message: 'no such option' },
    })
    const inspect = settled({ action: 'inspect' })

    expect(browserGroupsOf([snapshot])[0]?.actions[0]?.label).toBe('Read the page')
    expect(browserGroupsOf([fill])[0]?.actions[0]?.label).toBe('Filled a field')
    expect(browserGroupsOf([select])[0]?.actions[0]?.label).toBe('Chose an option')
    expect(browserGroupsOf([running])[0]?.actions[0]?.label).toBe('Filling a field')
    expect(browserGroupsOf([failed])[0]?.actions[0]?.label).toBe('Could not choose the option')
    expect(browserGroupsOf([inspect])[0]?.actions[0]?.label).toBe('Read the page')
  })

  it('names an unknown tab Browser and an unknown action honestly', () => {
    const call = browser({ action: 'wat', output: { ok: true } })
    const group = only(browserGroupsOf([call]))

    expect(group.title).toBe('Browser')
    expect(group.actions[0]?.label).toBe('Used the browser')
  })
})

function shellCall() {
  return aShell({ command: 'bun test' })
}
