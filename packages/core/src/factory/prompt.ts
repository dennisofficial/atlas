import { EJobKind } from './kind'
import { EMergePolicy, type RepositoryPolicy } from './settings'
import { jobTemplateOf } from './templates'

export type JobPromptInput = {
  kind: EJobKind
  name: string
  instructions: string
  repositories: readonly RepositoryPolicy[]
  openWorkLimit: number | null
}

const POLICY_LINES: Readonly<Record<EMergePolicy, string>> = {
  [EMergePolicy.Manual]: 'the operator merges. Mark the pull request ready and stop there.',
  [EMergePolicy.WhenGreen]: 'merge when green. Follow "Auto-merge" in the skill.',
}

const NO_REPOSITORY_LINE = 'The operator merges. Mark the pull request ready and stop there.'

const jobSectionOf = ({ kind, name, instructions }: JobPromptInput): string => {
  const template = jobTemplateOf(kind)
  if (template === undefined) return `## Your job: ${name}\n${instructions}`
  return `## Your job: ${template.name}\n${template.description} The skill has a section for it.`
}

const policySectionOf = (repositories: readonly RepositoryPolicy[]): string => {
  const lines = repositories.map(({ repo, policy }) => `- \`${repo}\`: ${POLICY_LINES[policy]}`)
  return `## Merge policy\n${lines.length === 0 ? NO_REPOSITORY_LINE : lines.join('\n')}`
}

const limitSectionOf = (limit: number | null): string => {
  if (limit === null) {
    return '## Limit on open work\nThe project sets no limit. Open only what the operator can review.'
  }
  const items = limit === 1 ? 'item' : 'items'
  return `## Limit on open work\nThis project has at most ${limit} ${items} in progress or in review at one time, across all its jobs. Open factory pull requests from earlier runs count, so finish those first.`
}

export const composeJobPrompt = (input: JobPromptInput): string => {
  const extra = input.kind === EJobKind.Custom ? '' : input.instructions
  return [
    'This is a run of one software factory job. Load the skill `software-factory` first: it is the procedure for this run.',
    jobSectionOf(input),
    policySectionOf(input.repositories),
    limitSectionOf(input.openWorkLimit),
    ...(extra === '' ? [] : [`## Instructions from the operator\n${extra}`]),
  ].join('\n\n')
}

const bareJobPromptOf = (kind: EJobKind): string =>
  `Do the ${kind} job of the software factory. Load the skill \`software-factory\` first.`

export const storedJobPromptOf = (args: { kind: EJobKind; instructions: string }): string =>
  args.instructions.trim() || bareJobPromptOf(args.kind)

export const jobInstructionsOf = (args: { kind: EJobKind; prompt: string }): string =>
  args.prompt === bareJobPromptOf(args.kind) ? '' : args.prompt
