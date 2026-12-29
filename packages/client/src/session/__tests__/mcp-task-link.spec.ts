import { describe, expect, it } from 'bun:test'
import { EMcpTaskLinkAction, EMcpTaskStatus } from '@dltech/atlas-core'
import type { SessionAnswerMcpTaskInput, SessionMcpTask } from '@dltech/atlas-protocol'

import {
  answerMcpTaskLink,
  EMcpTaskLinkStep,
  MCP_TASK_LINK_DECLINE_FAILED,
  MCP_TASK_LINK_LOOKALIKE,
  MCP_TASK_LINK_OPENED,
  MCP_TASK_LINK_UNOPENED,
  mcpTaskLinkCardKeyOf,
  mcpTaskLinkCardsOf,
  mcpTaskLinkViewOf,
} from '../mcp-task-link'

const LINK = {
  key: 'approval',
  url: 'https://hosts.example.com/go/abc',
  host: 'hosts.example.com',
  message: 'Approve the new node',
  opened: false,
}

const taskOf = (over: Partial<SessionMcpTask> = {}): SessionMcpTask => ({
  id: 'row-1',
  threadId: 'thread-1',
  toolCallId: 'call-1',
  server: 'posthog',
  tool: 'create_node',
  status: EMcpTaskStatus.InputRequired,
  startedAt: '2026-12-28T10:00:00.000Z',
  links: [LINK],
  ...over,
})

const cardOf = (over: Partial<typeof LINK> = {}) => {
  const [card] = mcpTaskLinkCardsOf([taskOf({ links: [{ ...LINK, ...over }] })])
  if (card === undefined) throw new Error('no card')
  return card
}

describe('the cards of the links that wait', () => {
  it('shows one card per task with a link, the oldest first', () => {
    const cards = mcpTaskLinkCardsOf([
      taskOf({ id: 'newer', startedAt: '2026-12-28T11:00:00.000Z' }),
      taskOf({ id: 'plain', links: undefined }),
      taskOf({ id: 'older' }),
    ])
    expect(cards.map((card) => card.taskId)).toEqual(['older', 'newer'])
    expect(cards[0]).toMatchObject({ server: 'PostHog', tool: 'create_node', ...LINK })
  })

  it('shows one card per link when a task asks for several pages', () => {
    const cards = mcpTaskLinkCardsOf([taskOf({ links: [LINK, { ...LINK, key: 'second' }] })])
    expect(cards.map((card) => card.key)).toEqual([LINK.key, 'second'])
    expect(new Set(cards.map(mcpTaskLinkCardKeyOf)).size).toBe(2)
  })

  it('has none for an older server', () => {
    expect(mcpTaskLinkCardsOf(undefined)).toEqual([])
  })
})

describe('what a card says', () => {
  it('stays usable after the page was opened', () => {
    const view = mcpTaskLinkViewOf({ card: cardOf({ opened: true }), step: EMcpTaskLinkStep.Idle })
    expect(view).toMatchObject({ openLabel: 'Open again', note: MCP_TASK_LINK_OPENED, busy: false })
  })

  it('warns about a host that can imitate another site, until the page was opened', () => {
    const host = 'xn--pple-43d.com'
    const noteOf = (opened: boolean) =>
      mcpTaskLinkViewOf({ card: cardOf({ host, opened }), step: EMcpTaskLinkStep.Idle }).note
    expect(noteOf(false)).toBe(MCP_TASK_LINK_LOOKALIKE)
    expect(noteOf(true)).toBe(MCP_TASK_LINK_OPENED)
    expect(mcpTaskLinkViewOf({ card: cardOf(), step: EMcpTaskLinkStep.Idle }).note).toBe(
      MCP_TASK_LINK_UNOPENED,
    )
  })

  it('holds the buttons while it declines and frees them after a failure', () => {
    expect(mcpTaskLinkViewOf({ card: cardOf(), step: EMcpTaskLinkStep.Declining }).busy).toBe(true)
    expect(
      mcpTaskLinkViewOf({ card: cardOf(), step: EMcpTaskLinkStep.DeclineFailed }),
    ).toMatchObject({ busy: false, error: MCP_TASK_LINK_DECLINE_FAILED })
  })
})

describe('answering a link', () => {
  it.each([
    [EMcpTaskLinkAction.Accept, EMcpTaskLinkStep.Idle, EMcpTaskLinkStep.OpenFailed],
    [EMcpTaskLinkAction.Decline, EMcpTaskLinkStep.Declined, EMcpTaskLinkStep.DeclineFailed],
  ])('sends %s with the key of the link', async (action, done, failed) => {
    const sent: SessionAnswerMcpTaskInput[] = []
    const answer = (
      answerMcpTask: (input: SessionAnswerMcpTaskInput) => Promise<{ answered: boolean }>,
    ) =>
      answerMcpTaskLink({ api: { answerMcpTask }, sessionId: 'session-1', card: cardOf(), action })
    expect(
      await answer(async (input) => {
        sent.push(input)
        return { answered: true }
      }),
    ).toBe(done)
    expect(sent).toEqual([{ sessionId: 'session-1', taskId: 'row-1', key: 'approval', action }])
    expect(
      await answer(async () => {
        throw new Error('offline')
      }),
    ).toBe(failed)
  })
})
