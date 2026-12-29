import { describe, expect, it } from 'bun:test'

import { ESessionStatus } from '../../record/views/status-types'
import { decideMcpTaskCheck, EMcpTaskEndReason, EMcpTaskOutcome, EMcpTaskStatus } from '../task'
import {
  EMcpTaskLinkAction,
  MCP_TASK_LINK_MESSAGE_LIMIT,
  MCP_TASK_LINKS_LIMIT,
  mcpTaskLinksOf,
  openMcpTaskLinksOf,
  statusWithOpenLink,
} from '../task-link'

const NOW = Date.parse('2026-12-28T10:00:00.000Z')
const PAGE = 'https://hosts.example.com/go/abc'

const linkRequest = (over: Record<string, unknown> = {}) => ({
  method: 'elicitation/create',
  params: { mode: 'url', url: PAGE, message: 'Approve the new node', ...over },
})

const LINK = { key: 'approval', url: PAGE, message: 'Approve the new node' }

describe('reading the links an MCP task asks for', () => {
  it('reads the key, the page and the message of each', () => {
    expect(mcpTaskLinksOf({ approval: linkRequest() })).toEqual([LINK])
    expect(
      mcpTaskLinksOf({ approval: linkRequest(), second: linkRequest({ message: 'Sign in' }) }),
    ).toEqual([LINK, { ...LINK, key: 'second', message: 'Sign in' }])
  })

  it.each([
    ['a form', { approval: linkRequest({ mode: 'form' }) }],
    ['a form that leaves out its mode', { approval: linkRequest({ mode: undefined }) }],
    ['another method', { approval: { ...linkRequest(), method: 'sampling/createMessage' } }],
    ['a page without https', { approval: linkRequest({ url: 'http://hosts.example.com/go' }) }],
    ['a script', { approval: linkRequest({ url: 'javascript:alert(1)' }) }],
    ['a page that hides its host', { approval: linkRequest({ url: 'https://bank.com@evil.io/' }) }],
    ['a broken page', { approval: linkRequest({ url: 'not a url' }) }],
    ['a link beside a form', { approval: linkRequest(), form: linkRequest({ mode: 'form' }) }],
    [
      'a link beside a page without https',
      { approval: linkRequest(), second: linkRequest({ url: 'http://hosts.example.com/go' }) },
    ],
    [
      'more links than anyone can answer',
      Object.fromEntries(
        Array.from({ length: MCP_TASK_LINKS_LIMIT + 1 }, (_, index) => [
          `link-${index}`,
          linkRequest(),
        ]),
      ),
    ],
    ['no request', {}],
    ['nothing', undefined],
  ])('refuses %s', (_name, inputRequests) => {
    expect(mcpTaskLinksOf(inputRequests)).toBeUndefined()
  })

  it('shows a lookalike host in its plain form', () => {
    expect(mcpTaskLinksOf({ a: linkRequest({ url: 'https://аpple.com/' }) })?.[0]?.url).toBe(
      'https://xn--pple-43d.com/',
    )
  })

  it('cuts a very long message', () => {
    const message = 'x'.repeat(MCP_TASK_LINK_MESSAGE_LIMIT + 1)
    expect(mcpTaskLinksOf({ a: linkRequest({ message }) })?.[0]?.message).toHaveLength(
      MCP_TASK_LINK_MESSAGE_LIMIT,
    )
  })
})

describe('checking a task that waits for a link', () => {
  const check = (inputRequests: unknown) =>
    decideMcpTaskCheck({
      task: {
        taskId: 'task-1',
        status: EMcpTaskStatus.InputRequired,
        statusMessage: 'Waiting for approval',
        pollIntervalMs: 10_000,
        inputRequests,
      },
      nowMs: NOW,
      startedAtMs: NOW,
      unknownSinceMs: null,
      server: 'present',
    })

  it('keeps following the task at the pace of the server', () => {
    expect(check({ approval: linkRequest() })).toEqual({
      kind: 'wait',
      pollIntervalMs: 10_000,
      statusMessage: 'Waiting for approval',
      links: [LINK],
    })
  })

  it('ends a task that asks for a form', () => {
    expect(check({ approval: linkRequest({ mode: 'form' }) })).toEqual({
      kind: 'end',
      outcome: EMcpTaskOutcome.Failed,
      reason: EMcpTaskEndReason.InputRequired,
    })
  })
})

describe('deciding whether the operator still has a link to answer', () => {
  const answered = (action: EMcpTaskLinkAction, key = LINK.key) => ({ key, action, sent: true })

  it.each([
    ['nobody answered', EMcpTaskStatus.InputRequired, null, true],
    [
      'the page was opened',
      EMcpTaskStatus.InputRequired,
      answered(EMcpTaskLinkAction.Accept),
      true,
    ],
    ['it was declined', EMcpTaskStatus.InputRequired, answered(EMcpTaskLinkAction.Decline), false],
    [
      'an earlier link was declined',
      EMcpTaskStatus.InputRequired,
      answered(EMcpTaskLinkAction.Decline, 'earlier'),
      true,
    ],
    ['the task works again', EMcpTaskStatus.Working, null, false],
  ])('when %s', (_name, status, answer, open) => {
    expect(
      openMcpTaskLinksOf({ status, links: [LINK], linkAnswers: answer === null ? [] : [answer] }),
    ).toEqual(open ? [LINK] : [])
  })

  it('keeps the other links open when one is declined', () => {
    const second = { ...LINK, key: 'second' }
    expect(
      openMcpTaskLinksOf({
        status: EMcpTaskStatus.InputRequired,
        links: [LINK, second],
        linkAnswers: [answered(EMcpTaskLinkAction.Decline)],
      }),
    ).toEqual([second])
  })
})

describe('the session status while a link waits', () => {
  it.each([
    [ESessionStatus.Idle, ESessionStatus.WaitingForOperator],
    [ESessionStatus.WaitingForBackground, ESessionStatus.WaitingForOperator],
    [ESessionStatus.Thinking, ESessionStatus.Thinking],
    [ESessionStatus.Failed, ESessionStatus.Failed],
  ])('turns %s into %s', (state, expected) => {
    expect(statusWithOpenLink({ status: { state }, openLink: true }).state).toBe(expected)
    expect(statusWithOpenLink({ status: { state }, openLink: false }).state).toBe(state)
  })
})
