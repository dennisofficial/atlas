import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, createElement, type ReactNode } from 'react'

import {
  lucideNativeMock,
  reactNativeMock,
  uiNativeMock,
} from '../../thread/__tests__/react-native-mock'
import { answerDraftOf, clearAnswerDraft, keepAnswerDraft } from '../answer-drafts'
import { decisionKeyOf } from '../backlog-answer'
import type { BacklogApi } from '../backlog-api'
import { DECISION, itemOf, setupBacklog } from './backlog-fixtures'

let typeAnswer = (_text: string) => {}

const buttonMock = ({
  label,
  variant,
  hint,
  disabled,
  loading,
  onPress,
}: {
  label: string
  variant?: string
  hint?: string
  disabled?: boolean
  loading?: boolean
  onPress: () => void
}) =>
  createElement(
    'button',
    {
      'aria-label': label,
      'data-variant': variant ?? 'default',
      'data-hint': hint,
      'data-loading': loading === true ? 'true' : undefined,
      disabled: disabled === true || loading === true,
      onClick: onPress,
      type: 'button',
    },
    label,
  )

mock.module('react-native', reactNativeMock)
mock.module('lucide-react-native', () => ({ ...lucideNativeMock(), PencilLine: () => null }))
mock.module('@dltech/atlas-ui-native', () => ({
  ...uiNativeMock(),
  Button: buttonMock,
  Card: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  Input: ({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) => {
    typeAnswer = onChangeText
    return createElement('textarea', { value, readOnly: true })
  },
  EButtonSize: { Lg: 'lg', Default: 'default' },
  EButtonVariant: { Default: 'default', Outline: 'outline', Ghost: 'ghost' },
}))

const { DecisionCard, OTHER_ANSWER_LABEL, SEND_ANSWER_LABEL, ASKING_SESSION_LABEL } = await import(
  '../decision-card'
)
const { useBacklogAnswer } = await import('../use-backlog-answer')

const item = itemOf({
  state: EBacklogState.NeedsDecision,
  decision: DECISION,
  sessions: { found: null, asked: { sessionId: 'ses_ask', title: 'Column cleanup' }, worked: null },
})
const key = decisionKeyOf(item)

const onAnswer = mock((_args: unknown) => undefined)

const mounted = async (node: () => ReactNode) => {
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  const Screen = () => node()
  await act(async () => root.render(<Screen />))
  const buttons = () => [...host.querySelectorAll('button')]
  const button = (label: string) => {
    const found = buttons().find((each) => each.getAttribute('aria-label') === label)
    if (found === undefined) throw new Error(`No ${label} button`)
    return found
  }
  return {
    host,
    button,
    labels: () => buttons().map((each) => each.getAttribute('aria-label')),
    field: () => host.querySelector('textarea'),
    press: async (label: string) => act(async () => button(label).click()),
    type: async (text: string) => act(async () => typeAnswer(text)),
    unmount: async () => act(async () => root.unmount()),
  }
}

const card = (over: { sending?: boolean; onOpenSession?: (id: string) => void } = {}) =>
  mounted(() => (
    <DecisionCard item={item} sending={over.sending ?? false} onAnswer={onAnswer} {...over} />
  ))

const answeringCard = (answer: BacklogApi['answer'], shown: BacklogItemSummary = item) => {
  const client: BacklogApi = { ...setupBacklog({}).client, answer }
  return mounted(() => {
    const answering = useBacklogAnswer({ client, reload: () => undefined })
    return (
      <DecisionCard
        item={shown}
        sending={answering.sending.has(decisionKeyOf(shown))}
        onAnswer={answering.answer}
      />
    )
  })
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await GlobalRegistrator.unregister()
})
beforeEach(() => {
  onAnswer.mockClear()
  clearAnswerDraft(key)
})

describe('DecisionCard', () => {
  it('offers one button per option, the recommended one first and filled', async () => {
    const view = await card({ onOpenSession: () => undefined })
    expect(view.labels()).toEqual(['Drop it', 'Keep it', OTHER_ANSWER_LABEL, ASKING_SESSION_LABEL])
    expect(view.button('Drop it').dataset.variant).toBe('default')
    expect(view.button('Drop it').dataset.hint).toBe('Recommended')
    expect(view.button('Keep it').dataset.variant).toBe('outline')
    expect(view.host.textContent).toContain('Recommendation: Nothing reads it.')
    expect(view.field()).toBeNull()
    await view.unmount()
  })

  it('answers with one tap on an option', async () => {
    const view = await card()
    await view.press('Keep it')
    expect(onAnswer).toHaveBeenCalledWith({ item, choice: { option: 'Keep it', text: '' } })
    expect(onAnswer).toHaveBeenCalledTimes(1)
    await view.unmount()
  })

  it('opens a text field for another answer and sends the words alone', async () => {
    const view = await card({ onOpenSession: () => undefined })
    await view.press(OTHER_ANSWER_LABEL)
    expect(view.labels()).toEqual(['Cancel', SEND_ANSWER_LABEL, ASKING_SESSION_LABEL])
    expect(view.button(SEND_ANSWER_LABEL).disabled).toBe(true)
    await view.type('Wait for the next release')
    await view.press(SEND_ANSWER_LABEL)
    expect(onAnswer).toHaveBeenCalledWith({
      item,
      choice: { option: null, text: 'Wait for the next release' },
    })
    await view.unmount()
  })

  it('drops the typed words on cancel', async () => {
    const view = await card()
    await view.press(OTHER_ANSWER_LABEL)
    await view.type('Never mind')
    await view.press('Cancel')
    expect(view.field()).toBeNull()
    expect(answerDraftOf(key).text).toBe('')
    await view.unmount()
  })

  it('reopens the text field over words that were not sent', async () => {
    keepAnswerDraft({ key, choice: { option: null, text: 'Half an answer' } })
    const view = await card()
    expect(view.field()?.value).toBe('Half an answer')
    await view.unmount()
  })

  it('holds every answer button while one is on its way', async () => {
    const view = await answeringCard(() => new Promise(() => undefined))
    await view.press('Keep it')
    expect(view.button('Keep it').dataset.loading).toBe('true')
    expect(view.button('Drop it').dataset.loading).toBeUndefined()
    expect(view.button('Drop it').disabled).toBe(true)
    expect(view.button(OTHER_ANSWER_LABEL).disabled).toBe(true)
    await view.unmount()
  })

  it('sends one answer when tapped again after the server accepted it', async () => {
    const answer = mock<BacklogApi['answer']>(async () => ({ ok: true, item, sessionId: null }))
    const view = await answeringCard(answer)
    await view.press('Keep it')
    await act(async () => view.button('Drop it').click())
    await act(async () => view.button('Keep it').click())
    expect(answer).toHaveBeenCalledTimes(1)
    await view.unmount()
  })

  it('takes another tap after a send that failed', async () => {
    const other = itemOf({ ...item, number: 2 })
    const answer = mock<BacklogApi['answer']>(async () => {
      throw new Error('offline')
    })
    const view = await answeringCard(answer, other)
    await view.press('Keep it')
    await view.press('Drop it')
    expect(answer).toHaveBeenCalledTimes(2)
    await view.unmount()
  })
})
