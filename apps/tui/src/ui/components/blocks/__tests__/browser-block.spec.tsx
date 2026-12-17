import { describe, expect, test } from 'bun:test'
import { testRender } from '@opentui/react/test-utils'
import React from 'react'

import { ECallState, type BrowserGroup, type ToolCall } from '@dltech/atlas-client/transcript'
import { toCallId } from '@dltech/atlas-core'

import { SPINNER_FRAMES } from '../../../glyphs'
import { EMark } from '../../../tool-marks'
import { BrowserBlock } from '../browser-block'
import { ToolRunBlock } from '../tool-run-block'

const clicked = {
  callId: 'call-1',
  label: 'Clicked',
  pending: false,
  running: false,
  failed: false,
}
const typed = { ...clicked, callId: 'call-2', label: 'Typed' }

const group = (overrides: Partial<BrowserGroup> = {}): BrowserGroup => ({
  key: 'call-1',
  tabId: 'tab-1',
  title: 'dashboard.stripe.com',
  actions: [clicked, typed],
  running: false,
  failed: false,
  ...overrides,
})

const frameOf = async (node: React.ReactNode): Promise<string> => {
  const { renderOnce, captureCharFrame } = await testRender(node, { width: 72, height: 24 })
  await renderOnce()
  return captureCharFrame()
}

const block = {
  inner: 68,
  mark: EMark.Dim,
  opensCluster: true,
  opened: new Set<string>(),
  onToggle: () => undefined,
}

const spins = (frame: string): boolean => SPINNER_FRAMES.some((glyph) => frame.includes(glyph))

describe('the browser card', () => {
  test('can fold a live card and expand its history independently', async () => {
    const opened = new Set(['more:call-1', 'call-1'])
    const card = { ...block, opened, group: group(), trailing: true }
    expect(await frameOf(<BrowserBlock {...card} active />)).not.toContain('Clicked')
    expect(await frameOf(<BrowserBlock {...card} active={false} />)).toContain('Clicked')
  })

  test('shows the host and the last action, with the rows closed', async () => {
    const frame = await frameOf(
      <BrowserBlock group={group()} {...block} active={false} trailing={false} />,
    )

    expect(frame).toContain('dashboard.stripe.com')
    expect(frame).toContain('Typed')
    expect(frame).not.toContain('Clicked')
  })

  test('lists every action once it is running', async () => {
    const frame = await frameOf(
      <BrowserBlock
        group={group({
          running: true,
          actions: [clicked, { ...typed, label: 'Typing', running: true }],
        })}
        {...block}
        active
        trailing={false}
      />,
    )

    expect(frame).toContain('Clicked')
    expect(frame).toContain('Typing')
  })

  test('leaves a waiting action neutral, with no checkmark', async () => {
    const frame = await frameOf(
      <BrowserBlock
        group={group({
          actions: [{ ...clicked, label: 'Waiting for the browser', pending: true }],
        })}
        {...block}
        opened={new Set(['call-1'])}
        active
        trailing
      />,
    )

    expect(frame).toContain('Waiting for the browser')
    expect(frame).toContain('○')
    expect(frame).not.toContain('✓')
  })

  test('keeps a failed action visible in the error colour', async () => {
    const frame = await frameOf(
      <BrowserBlock
        group={group({
          failed: true,
          actions: [clicked, { ...typed, failed: true }],
        })}
        {...block}
        opened={new Set(['call-1'])}
        active={false}
        trailing={false}
      />,
    )

    expect(frame).toContain('✗')
    expect(frame).toContain('Typed')
  })

  test('marks an action the turn ended before as stopped, not waiting', async () => {
    const frame = await frameOf(
      <BrowserBlock
        group={group({
          actions: [{ ...clicked, label: 'Did not finish', pending: true }],
        })}
        {...block}
        opened={new Set(['call-1'])}
        active={false}
        trailing
      />,
    )

    expect(frame).toContain('Did not finish')
    expect(frame).toContain('–')
    expect(frame).not.toContain('○')
    expect(frame).not.toContain('✓')
    expect(spins(frame)).toBe(false)
  })
})

const call = (args: {
  callId: string
  name: string
  input: unknown
  output: unknown
  state?: ECallState
  liveOutput?: string
}): ToolCall => ({
  callId: toCallId(args.callId),
  name: args.name,
  input: args.input,
  output: args.output,
  modelText: '',
  state: args.state ?? ECallState.Ok,
  note: null,
  at: '2026-12-17T10:00:00.000Z',
  settledAt: args.state === ECallState.Pending ? null : '2026-12-17T10:00:01.000Z',
  ...(args.liveOutput === undefined ? {} : { liveOutput: args.liveOutput }),
  attachments: [],
})

describe('a run holding browser calls', () => {
  test('draws the card instead of a tool sentence for the browser call', async () => {
    const browser = call({
      callId: 'call-1',
      name: 'browser',
      input: { action: 'click', tabId: 'tab-1' },
      output: { ok: true, message: 'Clicked', tabId: 'tab-1', host: 'dashboard.stripe.com' },
    })
    const shell = call({
      callId: 'call-2',
      name: 'bash',
      input: { command: 'ls' },
      output: { stdout: 'a.txt' },
    })

    const frame = await frameOf(
      <ToolRunBlock
        run={{ key: 'tools:call-1', openedBy: toCallId('call-1'), calls: [browser] }}
        width={72}
        cwd=""
      />,
    )
    const mixed = await frameOf(
      <ToolRunBlock
        run={{
          key: 'tools:call-1',
          openedBy: toCallId('call-1'),
          calls: [browser, shell],
        }}
        width={72}
        cwd=""
      />,
    )

    expect(frame).toContain('dashboard.stripe.com')
    expect(mixed).toContain('dashboard.stripe.com')
    expect(mixed).toContain('ls')
    expect(mixed).not.toContain('Used the browser')
  })
})

describe('a card followed by other work in the same run', () => {
  test('opens as the trailing card, then closes once the run moves on', async () => {
    const scrolled = call({
      callId: 'call-1',
      name: 'browser',
      input: { action: 'scroll', tabId: 'tab-1' },
      output: { ok: true, message: 'Scrolled', tabId: 'tab-1', host: 'dashboard.stripe.com' },
    })
    const clicked = call({
      callId: 'call-2',
      name: 'browser',
      input: { action: 'click', tabId: 'tab-1' },
      output: { ok: true, message: 'Clicked', tabId: 'tab-1', host: 'dashboard.stripe.com' },
    })
    const shell = call({
      callId: 'call-3',
      name: 'bash',
      input: { command: 'ls' },
      output: { stdout: 'a.txt' },
    })

    const trailing = await frameOf(
      <ToolRunBlock
        run={{
          key: 'tools:call-1',
          openedBy: toCallId('call-1'),
          calls: [scrolled, clicked],
        }}
        width={72}
        cwd=""
        active
        trailing
      />,
    )
    const followed = await frameOf(
      <ToolRunBlock
        run={{
          key: 'tools:call-1',
          openedBy: toCallId('call-1'),
          calls: [scrolled, clicked, shell],
        }}
        width={72}
        cwd=""
        active
        trailing
      />,
    )

    expect(trailing).toContain('Scrolled')
    expect(followed).toContain('dashboard.stripe.com')
    expect(followed).toContain('ls')
    expect(followed).toContain('Clicked')
    expect(followed).not.toContain('Scrolled')
  })
})

describe('a browser card at the tail of a live run', () => {
  const clicked = call({
    callId: 'call-1',
    name: 'browser',
    input: { action: 'click', tabId: 'tab-1' },
    output: { ok: true, message: 'Clicked', tabId: 'tab-1', host: 'dashboard.stripe.com' },
  })
  const scrolling = call({
    callId: 'call-2',
    name: 'browser',
    input: { action: 'scroll', tabId: 'tab-1' },
    output: undefined,
    state: ECallState.Pending,
    liveOutput: JSON.stringify({ tabId: 'tab-1', host: 'dashboard.stripe.com' }),
  })

  const frameFor = (active: boolean): Promise<string> =>
    frameOf(
      <ToolRunBlock
        run={{ key: 'tools:call-1', openedBy: toCallId('call-1'), calls: [clicked, scrolling] }}
        width={72}
        cwd=""
        active={active}
        trailing
      />,
    )

  test('opens while the action runs, and closes with a stopped row once the turn ends', async () => {
    const live = await frameFor(true)
    const ended = await frameFor(false)

    expect(live).toContain('Clicked')
    expect(live).toContain('Scrolling')
    expect(spins(live)).toBe(true)

    expect(ended).toContain('Did not finish')
    expect(ended).not.toContain('Clicked')
    expect(spins(ended)).toBe(false)
  })
})
