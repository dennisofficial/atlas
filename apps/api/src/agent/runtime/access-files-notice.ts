import { EProjectFileState, type ProjectFileOutcome } from './project-files'

const REWRITTEN_ON_CHANGE =
  'Atlas writes the Cloud files to the sandbox again at the start of the next turn after the operator changes them, so a change you make to them in the sandbox is lost then.'

const pathsIn = (args: {
  outcomes: readonly ProjectFileOutcome[]
  state: EProjectFileState
}): string =>
  args.outcomes
    .filter((outcome) => outcome.state === args.state)
    .map((outcome) => outcome.path)
    .join(', ')

const withReason = (outcome: ProjectFileOutcome): string =>
  outcome.reason === undefined ? outcome.path : `${outcome.path} — ${outcome.reason}`

const problemsOf = (outcomes: readonly ProjectFileOutcome[]): readonly string[] => {
  const sentences: string[] = []
  const unexcluded = outcomes
    .filter((outcome) => outcome.state === EProjectFileState.WrittenNotExcluded)
    .map(withReason)
  if (unexcluded.length > 0) {
    sentences.push(
      `Atlas wrote these Cloud files, but it could not add them to .git/info/exclude, so git shows them as untracked changes: ${unexcluded.join('; ')}. Do not commit them. Offer a .gitignore line in a pull request.`,
    )
  }
  const excluded = pathsIn({ outcomes, state: EProjectFileState.WrittenLocallyExcluded })
  if (excluded !== '') {
    sentences.push(
      `Atlas wrote these Cloud files, which git does not ignore: ${excluded}. Atlas added them to .git/info/exclude, so they are protected in this clone only. Offer the operator a pull request that adds them to .gitignore.`,
    )
  }
  const tracked = pathsIn({ outcomes, state: EProjectFileState.SkippedTracked })
  if (tracked !== '') {
    sentences.push(
      `Atlas did not write these files, because git tracks them: ${tracked}. A write would show as a change to commit. The path is probably wrong, or the file must be untracked first. Tell the operator and offer the fix.`,
    )
  }
  const unwritten = outcomes
    .filter(
      (outcome) =>
        outcome.state === EProjectFileState.Failed ||
        outcome.state === EProjectFileState.SkippedNoRepository ||
        outcome.state === EProjectFileState.SkippedNoHome,
    )
    .map(withReason)
  if (unwritten.length > 0) {
    sentences.push(`Atlas could not write these files: ${unwritten.join('; ')}.`)
  }
  return sentences
}

export const accessFilesNoticeOf = (mounted: readonly ProjectFileOutcome[]): string =>
  [...problemsOf(mounted), REWRITTEN_ON_CHANGE].join('\n\n')
