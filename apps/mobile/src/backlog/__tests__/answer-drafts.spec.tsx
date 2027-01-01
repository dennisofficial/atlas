import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { NO_ANSWER } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { answerDraftOf, keepAnswerDraft } from '../answer-drafts'
import { decisionKeyOf } from '../backlog-answer'
import type { BacklogApi } from '../backlog-api'
import { DECISION, itemOf, setupBacklog } from './backlog-fixtures'

const alerts: string[] = []
mock.module('../backlog-alerts', () => ({
  alertBacklogFailure: ({ title }: { title: string }) => alerts.push(title),
  alertBacklogRefusal: ({ title }: { title: string }) => alerts.push(title),
}))

const { useBacklogAnswer } = await import('../use-backlog-answer')

const item = itemOf({ state: EBacklogState.NeedsDecision, decision: DECISION })
const key = decisionKeyOf(item)
const choice = { option: null, text: 'Wait for the next release' }

const sendAndClose = async (answer: BacklogApi['answer']) => {
  const { createRoot } = await import('react-dom/client')
  const client: BacklogApi = { ...setupBacklog({}).client, answer }
  let send = () => {}
  const Probe = () => {
    const answering = useBacklogAnswer({ client, reload: () => undefined })
    send = () => answering.answer({ item, choice })
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  keepAnswerDraft({ key, choice })
  await act(async () => send())
  await act(async () => root.unmount())
}

describe('the draft of an answer', () => {
  beforeAll(() => {
    GlobalRegistrator.register()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  it('belongs to one question of one item', () => {
    keepAnswerDraft({ key, choice })
    const later = itemOf({ decision: { ...DECISION, askedAt: '2027-01-02T00:00:00.000Z' } })
    expect(answerDraftOf(key)).toEqual(choice)
    expect(answerDraftOf(decisionKeyOf(later))).toEqual(NO_ANSWER)
  })

  it('stays when the send fails after the screen closed', async () => {
    let fail = () => {}
    await sendAndClose(
      () => new Promise((_resolve, reject) => (fail = () => reject(new Error('offline')))),
    )
    await act(async () => fail())
    expect(alerts).toEqual(['Could not answer #1'])
    expect(answerDraftOf(key)).toEqual(choice)
  })

  it('goes once the answer is accepted', async () => {
    await sendAndClose(async () => ({ ok: true, item, sessionId: null }))
    expect(answerDraftOf(key)).toEqual(NO_ANSWER)
  })
})
