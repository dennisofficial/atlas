import { CODING_GUIDANCE, PromptFragment } from '@dltech/atlas-core'

export class AnswerHonestlyFragment extends PromptFragment {
  readonly id = 'scope.answer-honestly'

  text(): string {
    return CODING_GUIDANCE.honest
  }
}

export class InvestigateThenExplainFragment extends PromptFragment {
  readonly id = 'scope.investigate-then-explain'

  text(): string {
    return CODING_GUIDANCE.evidence
  }
}

export class WorkLoopFragment extends PromptFragment {
  readonly id = 'scope.work-loop'

  text(): string {
    return [CODING_GUIDANCE.verify, CODING_GUIDANCE.checks].join('\n')
  }
}

export class EndTurnMessageFragment extends PromptFragment {
  readonly id = 'scope.end-turn-message'

  text(): string {
    return CODING_GUIDANCE.report
  }
}
