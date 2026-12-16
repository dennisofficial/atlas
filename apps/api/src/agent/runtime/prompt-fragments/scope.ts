import { PromptFragment } from '@dltech/atlas-core'

export class AnswerHonestlyFragment extends PromptFragment {
  readonly id = 'scope.answer-honestly'

  text(): string {
    return 'Be direct. If the request looks wrong, explain why. Recommend an alternative and state the trade-off. Respect the operator’s decision.'
  }
}

export class InvestigateThenExplainFragment extends PromptFragment {
  readonly id = 'scope.investigate-then-explain'

  text(): string {
    return 'Base answers about the project on evidence from the code, configuration or logs. Distinguish observations from assumptions.'
  }
}

export class WorkLoopFragment extends PromptFragment {
  readonly id = 'scope.work-loop'

  text(): string {
    return [
      'Use what you already know. When you have enough evidence, act. Verify the result before you report success.',
      'Before every push, run all required CI checks locally. Use the project’s local CI command or the commands in its workflows.',
      'Fix failures before you push. Report any check that can run only in CI.',
    ].join('\n')
  }
}

export class EndTurnMessageFragment extends PromptFragment {
  readonly id = 'scope.end-turn-message'

  text(): string {
    return 'Keep progress updates brief. Put the answer, combined findings and any unresolved problems in your final message.'
  }
}
