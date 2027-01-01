import type { BacklogAnswerChoice } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { useCallback, useRef, useState } from 'react'

import { clearAnswerDraft } from './answer-drafts'
import { alertBacklogFailure, alertBacklogRefusal } from './backlog-alerts'
import { decisionKeyOf, type IAnsweredNotice, sendBacklogAnswer } from './backlog-answer'
import type { BacklogApi } from './backlog-api'

export type IBacklogAnswering = {
  sending: ReadonlySet<string>
  notice: IAnsweredNotice | null
  dismiss: () => void
  answer: (args: { item: BacklogItemSummary; choice: BacklogAnswerChoice }) => void
}

export const useBacklogAnswer = ({
  client,
  reload,
}: {
  client: BacklogApi | null
  reload: () => void
}): IBacklogAnswering => {
  const inFlight = useRef(new Set<string>())
  const [sending, setSending] = useState<ReadonlySet<string>>(() => new Set())
  const [notice, setNotice] = useState<IAnsweredNotice | null>(null)

  const handleAnswer = async ({
    item,
    choice,
  }: {
    item: BacklogItemSummary
    choice: BacklogAnswerChoice
  }) => {
    const key = decisionKeyOf(item)
    if (client === null || inFlight.current.has(key)) return
    inFlight.current.add(key)
    setSending(new Set(inFlight.current))
    setNotice(null)
    const title = `Could not answer #${item.number}`
    let accepted = false
    try {
      const result = await sendBacklogAnswer({ client, item, choice })
      if (result === undefined) return
      if (!result.ok) {
        alertBacklogRefusal({ title, message: result.message })
        return
      }
      accepted = true
      clearAnswerDraft(key)
      setNotice(result.notice)
    } catch (error) {
      alertBacklogFailure({ title, error })
    } finally {
      if (!accepted) {
        inFlight.current.delete(key)
        setSending(new Set(inFlight.current))
      }
      reload()
    }
  }

  return {
    sending,
    notice,
    dismiss: useCallback(() => setNotice(null), []),
    answer: (args) => void handleAnswer(args),
  }
}
