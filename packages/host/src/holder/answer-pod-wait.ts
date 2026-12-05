import type { PendingDrain } from '@dltech/atlas-agent'
import type { InboxEntry } from '@dltech/atlas-core'

import {
  isCancelAnswer,
  type OperatorAnswerHandling,
  type OperatorAnswerIntake,
} from './operator-answer'

export type IntakePreparation = {
  podless?: boolean | undefined
  signal?: AbortSignal | undefined
}

export type AnswerPass = {
  handling: OperatorAnswerHandling
  operatorAnswers: OperatorAnswerIntake | undefined
}

const deferralTracked = (
  answers: OperatorAnswerIntake | undefined,
): { answers: OperatorAnswerIntake | undefined; deferred: () => boolean } => {
  let deferred = false
  if (answers === undefined) return { answers, deferred: () => deferred }
  const handle: OperatorAnswerIntake['handle'] = async (entry, handling) => {
    const outcome = await answers.handle(entry, handling)
    if (outcome.pending === true) deferred = true
    return outcome
  }
  return { answers: { ...answers, handle }, deferred: () => deferred }
}

export class AnswerPodWait {
  private readonly interrupts = new Set<AbortController>()

  interruptFor(entries: readonly InboxEntry[] | undefined): void {
    if (entries?.some(isCancelAnswer) !== true) return
    for (const interrupt of this.interrupts) interrupt.abort()
  }

  async prepare(args: {
    preparation: IntakePreparation
    answers: OperatorAnswerIntake | undefined
    drain: (pass: AnswerPass) => Promise<PendingDrain>
  }): Promise<PendingDrain> {
    const { preparation, answers } = args
    const passOf = async (podless: boolean) => {
      const tracked = deferralTracked(answers)
      const drained = await args.drain({ handling: { podless }, operatorAnswers: tracked.answers })
      return { wakesTurn: drained.wakesTurn, deferred: tracked.deferred() }
    }
    let pass = await passOf(true)
    let wakesTurn = pass.wakesTurn
    const waits = () => pass.deferred && !wakesTurn && preparation.podless !== true
    while (answers !== undefined && waits()) {
      const interrupt = new AbortController()
      this.interrupts.add(interrupt)
      const turn = preparation.signal ?? AbortSignal.abort()
      const ready = await answers
        .podReady(AbortSignal.any([turn, interrupt.signal]))
        .finally(() => this.interrupts.delete(interrupt))
      if (!ready && (turn.aborted || !interrupt.signal.aborted)) break
      pass = await passOf(!ready)
      wakesTurn ||= pass.wakesTurn
      if (ready) break
    }
    return { drafts: [], wakesTurn }
  }
}
