import { CODING_GUIDANCE, PromptFragment } from '@dltech/atlas-core'

export class DestructiveActionsFragment extends PromptFragment {
  readonly id = 'safety.destructive-actions'

  text(): string {
    return [
      CODING_GUIDANCE.destructive,
      'If the target is unclear, stop and ask the operator: a sub-agent leaves the target alone and reports it.',
      CODING_GUIDANCE.recovery,
    ].join('\n')
  }
}

export class GitEtiquetteFragment extends PromptFragment {
  readonly id = 'safety.git-etiquette'

  text(): string {
    return [
      'For requested code changes, commit, push and open a draft pull request unless the operator says otherwise.',
      'Keep it in draft while blocked. Mark it ready only after implementation, review and validation are complete.',
      'The parent owns publication. A sub-agent may publish only if its brief explicitly delegates that step.',
      'Stage only the intended files, by name. If a commit hook fails, fix the cause, stage the fixes and commit again. Do not amend or skip the hook.',
    ].join('\n')
  }
}
