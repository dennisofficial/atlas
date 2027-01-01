import { describe, expect, it } from 'bun:test'

import {
  composeJobPrompt,
  EJobKind,
  EMergePolicy,
  factorySettingsOf,
  jobInstructionsOf,
  repositoryPoliciesOf,
  storedJobPromptOf,
} from '..'

const repositories = [
  { repo: 'acme/app', policy: EMergePolicy.WhenGreen },
  { repo: 'acme/docs', policy: EMergePolicy.Manual },
]

describe('the prompt of a job', () => {
  it('names the job, the skill, the merge policy of each repository and the limit', () => {
    const prompt = composeJobPrompt({
      kind: EJobKind.TestHealth,
      name: 'Test health',
      instructions: 'Skip the end to end suite.',
      repositories,
      openWorkLimit: 3,
    })

    expect(prompt).toBe(
      [
        'This is a run of one software factory job. Load the skill `software-factory` first: it is the procedure for this run.',
        '## Your job: Test health\nFix flaky tests and slow CI checks. The skill has a section for it.',
        '## Merge policy\n- `acme/app`: merge when green. Follow "Auto-merge" in the skill.\n- `acme/docs`: the operator merges. Mark the pull request ready and stop there.',
        '## Limit on open work\nThis project has at most 3 items in progress or in review at one time, across all its jobs. Open factory pull requests from earlier runs count, so finish those first.',
        '## Instructions from the operator\nSkip the end to end suite.',
      ].join('\n\n'),
    )
  })

  it('leaves out the instructions when there are none', () => {
    const prompt = composeJobPrompt({
      kind: EJobKind.Speed,
      name: 'Speed',
      instructions: '',
      repositories: [],
      openWorkLimit: null,
    })

    expect(prompt).not.toContain('Instructions from the operator')
    expect(prompt).toContain(
      'The operator merges. Mark the pull request ready and stop there.\n\n## Limit on open work\nThe project sets no limit. Open only what the operator can review.',
    )
  })

  it('gives a custom job its name and its instructions as the job', () => {
    const prompt = composeJobPrompt({
      kind: EJobKind.Custom,
      name: 'Changelog',
      instructions: 'Write the changelog of the week.',
      repositories,
      openWorkLimit: 1,
    })

    expect(prompt).toContain('## Your job: Changelog\nWrite the changelog of the week.')
    expect(prompt).not.toContain('Instructions from the operator')
    expect(prompt).toContain('at most 1 item in progress or in review')
  })
})

describe('the stored prompt of a job', () => {
  it('is the extra instructions of the operator', () => {
    const stored = storedJobPromptOf({ kind: EJobKind.Docs, instructions: '  Only the API.  ' })

    expect(stored).toBe('Only the API.')
    expect(jobInstructionsOf({ kind: EJobKind.Docs, prompt: stored })).toBe('Only the API.')
  })

  it('is never empty, so an older instance can read and run the routine', () => {
    const stored = storedJobPromptOf({ kind: EJobKind.Docs, instructions: '' })

    expect(stored).toContain('software-factory')
    expect(jobInstructionsOf({ kind: EJobKind.Docs, prompt: stored })).toBe('')
  })
})

describe('the settings of a factory', () => {
  it('are none for a project without them or with a value that does not parse', () => {
    expect(factorySettingsOf(null)).toBeNull()
    expect(factorySettingsOf({ enabled: 'yes' })).toBeNull()
  })

  it('give a repository without its own policy to the operator', () => {
    const settings = factorySettingsOf({
      enabled: true,
      mergePolicies: { 'acme/app': 'when-green' },
    })

    expect(repositoryPoliciesOf({ repos: ['acme/app', 'acme/new'], settings })).toEqual([
      { repo: 'acme/app', policy: EMergePolicy.WhenGreen },
      { repo: 'acme/new', policy: EMergePolicy.Manual },
    ])
  })
})
