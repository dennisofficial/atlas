import { describe, expect, it } from 'bun:test'

import { decisionKeyOf, sendBacklogAnswer } from '../backlog-answer'
import { DECISION, itemOf, setupBacklog } from './backlog-fixtures'

const asked = itemOf({ decision: DECISION })

describe('answering a question', () => {
  it('sends the chosen option for the question it was asked for and names the session', async () => {
    const answered = itemOf({
      sessions: {
        found: null,
        asked: { sessionId: 'ses_ask', title: 'Schema cleanup' },
        worked: null,
      },
    })
    const { client, requests } = setupBacklog({
      'backlog.answer': { ok: true, item: answered, sessionId: 'ses_ask' },
    })
    const result = await sendBacklogAnswer({
      client,
      item: asked,
      choice: { option: 'Drop it', text: '  ' },
    })
    expect(requests).toEqual([
      {
        route: 'backlog.answer',
        input: { projectId: 'p1', number: 1, askedAt: DECISION.askedAt, option: 'Drop it' },
      },
    ])
    expect(result).toMatchObject({
      ok: true,
      notice: { sessionId: 'ses_ask', sessionTitle: 'Schema cleanup' },
    })
  })

  it('gives back the message of a refused answer', async () => {
    const { client } = setupBacklog({
      'backlog.answer': { ok: false, message: 'The question changed.', item: asked },
    })
    expect(
      await sendBacklogAnswer({ client, item: asked, choice: { option: null, text: 'Keep' } }),
    ).toEqual({ ok: false, message: 'The question changed.' })
  })

  it('sends nothing without an option or words', async () => {
    const { client, requests } = setupBacklog({})
    expect(
      await sendBacklogAnswer({ client, item: asked, choice: { option: null, text: ' ' } }),
    ).toBeUndefined()
    expect(requests).toEqual([])
  })

  it('tells two questions of one item apart', () => {
    const again = { ...DECISION, askedAt: '2026-12-31T00:00:00.000Z' }
    expect(decisionKeyOf(asked)).not.toBe(decisionKeyOf(itemOf({ decision: again })))
  })
})
