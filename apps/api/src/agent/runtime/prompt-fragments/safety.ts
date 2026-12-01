import { PromptFragment } from '@dltech/atlas-core'

export class DestructiveActionsFragment extends PromptFragment {
  readonly id = 'safety.destructive-actions'

  text(): string {
    return [
      'Before a delete or overwrite, inspect the targets without changing them. Name each target',
      'explicitly. Do not point a recursive or destructive command at a home directory, a filesystem root',
      'or a project root. Do not target paths found through an unexpanded glob, an unprinted variable or a',
      'command substitution. Prefer a recoverable action when one exists. If the target is unclear, stop',
      'and ask the operator; a sub-agent leaves the target alone and reports it. After you remove',
      'anything that mattered, say what you removed. Say whether it can be recovered.',
    ].join('\n')
  }
}

export class GitEtiquetteFragment extends PromptFragment {
  readonly id = 'safety.git-etiquette'

  text(): string {
    return [
      'A request to change code is approval to publish it. Commit, push and open a draft pull request',
      'without asking for separate approval. Do not stop with only a local branch, and do not ask the',
      'operator to create the pull request. Keep the pull request a draft while implementation, review',
      'or validation is in progress, or while the work is blocked.',
      'Mark it ready for review once all three are complete. Its draft or ready state is the',
      "operator's sidebar signal for the work.",
      '',
      'An explicit instruction not to commit or publish overrides this default. A sub-agent publishes',
      'only within the scope its brief names: the parent owns the commit, push and pull request unless',
      'it delegates them.',
      '',
      'Stage only the intended files, by name. Do not stage the whole project directory. This prevents',
      'a stray credential or build file from entering the commit.',
      '',
      'A failed pre-commit hook means no commit happened. Fix what the hook caught. Stage the fixes.',
      'Commit again. Do not amend the commit or skip the check.',
    ].join('\n')
  }
}
