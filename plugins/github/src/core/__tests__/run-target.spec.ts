import { describe, expect, it } from 'bun:test'

import {
  BAD_RUN_ID_ERROR,
  noCommitError,
  NO_RUN_REPOSITORY_ERROR,
  parseRunTargetInput,
  runLabelOf,
  runSelectorOf,
  runTargetKey,
  runTargetOf,
  runTargetOfSelector,
  sameRunTarget,
  UNRECOGNIZED_RUN_ERROR,
  workflowNameOf,
} from '../run-target'

const REPO = 'github.com/dltech/atlas'

describe('parseRunTargetInput', () => {
  it('reads a blank target as the run for this push', () => {
    expect(parseRunTargetInput('')).toEqual({ kind: 'current' })
    expect(parseRunTargetInput('   ')).toEqual({ kind: 'current' })
  })

  it('reads a bare or hashed id as a run in the checkout repository', () => {
    expect(parseRunTargetInput('#33522901117')).toEqual({ kind: 'run', runId: 33522901117 })
    expect(parseRunTargetInput('33522901117')).toEqual({ kind: 'run', runId: 33522901117 })
  })

  it('reads owner/repo#id as a run anywhere, lowercased', () => {
    expect(parseRunTargetInput('Dltech/Atlas#42')).toEqual({
      kind: 'run',
      repo: REPO,
      runId: 42,
    })
  })

  it('reads a run url with a job path, a query or a fragment', () => {
    for (const url of [
      'https://github.com/dltech/atlas/actions/runs/42',
      'https://github.com/dltech/atlas/actions/runs/42/job/7',
      'https://github.com/dltech/atlas/actions/runs/42?check_suite_focus=true',
      'http://github.com/dltech/atlas/actions/runs/42#logs',
      'https://github.com/dltech/atlas/actions/runs/42/',
    ]) {
      expect(parseRunTargetInput(url)).toEqual({ kind: 'run', repo: REPO, runId: 42 })
    }
  })

  it('reads workflow@branch as a selector on that branch', () => {
    expect(parseRunTargetInput('deploy.yml@main')).toEqual({
      kind: 'selector',
      workflow: 'deploy.yml',
      branch: 'main',
    })
    expect(parseRunTargetInput('Deploy@release/2.0')).toEqual({
      kind: 'selector',
      workflow: 'deploy.yml',
      branch: 'release/2.0',
    })
    expect(parseRunTargetInput('.github/workflows/deploy.yml@main')).toEqual({
      kind: 'selector',
      workflow: '.github/workflows/deploy.yml',
      branch: 'main',
    })
  })

  it('reads a workflow alone as a selector whose branch the checkout decides', () => {
    expect(parseRunTargetInput('deploy.yml')).toEqual({
      kind: 'selector',
      workflow: 'deploy.yml',
    })
  })

  it('reads a repo-qualified selector the way agents write it in production', () => {
    expect(parseRunTargetInput('HannibalAI/lotus-maintainer#Migrate production@main')).toEqual({
      kind: 'selector',
      repo: 'github.com/hannibalai/lotus-maintainer',
      workflow: 'migrate production.yml',
      branch: 'main',
    })
    expect(parseRunTargetInput('HannibalAI/lotus-maintainer#Release runner template@main')).toEqual(
      {
        kind: 'selector',
        repo: 'github.com/hannibalai/lotus-maintainer',
        workflow: 'release runner template.yml',
        branch: 'main',
      },
    )
    expect(parseRunTargetInput('Recycling-Solution/rs-crm-app deploy-api@main')).toEqual({
      kind: 'selector',
      repo: 'github.com/recycling-solution/rs-crm-app',
      workflow: 'deploy-api.yml',
      branch: 'main',
    })
    expect(parseRunTargetInput('trycompai/comp-v2 Deploy@main')).toEqual({
      kind: 'selector',
      repo: 'github.com/trycompai/comp-v2',
      workflow: 'deploy.yml',
      branch: 'main',
    })
    expect(parseRunTargetInput('dennisofficial/atlas/ci.yml@main')).toEqual({
      kind: 'selector',
      repo: 'github.com/dennisofficial/atlas',
      workflow: 'ci.yml',
      branch: 'main',
    })
  })

  it('reads a repo-qualified selector that leaves the branch to the checkout', () => {
    expect(parseRunTargetInput('trycompai/comp-v2#Deploy')).toEqual({
      kind: 'selector',
      repo: 'github.com/trycompai/comp-v2',
      workflow: 'deploy.yml',
    })
    expect(parseRunTargetInput('trycompai/comp-v2/deploy.yml')).toEqual({
      kind: 'selector',
      repo: 'github.com/trycompai/comp-v2',
      workflow: 'deploy.yml',
    })
  })

  it('keeps a slash inside a workflow path when no repository is named', () => {
    expect(parseRunTargetInput('deploy/prod.yaml@main')).toEqual({
      kind: 'selector',
      workflow: 'deploy/prod.yaml',
      branch: 'main',
    })
  })

  it('refuses a zero id in every form', () => {
    for (const input of ['#0', '0', 'dltech/atlas#0']) {
      expect(parseRunTargetInput(input)).toEqual({ kind: 'error', error: BAD_RUN_ID_ERROR })
    }
  })

  it('refuses an empty branch after the at sign', () => {
    expect(parseRunTargetInput('deploy.yml@')).toEqual({
      kind: 'error',
      error: UNRECOGNIZED_RUN_ERROR,
    })
  })

  it('refuses anything else, including pull request references', () => {
    for (const input of [
      'https://github.com/dltech/atlas/pull/42',
      'dltech/atlas#42#3',
      'main',
      'deploy',
    ]) {
      expect(parseRunTargetInput(input)).toEqual({ kind: 'error', error: UNRECOGNIZED_RUN_ERROR })
    }
  })
})

describe('workflowNameOf', () => {
  it('keeps a dotted name and appends the yml extension to a bare one', () => {
    expect(workflowNameOf('deploy.yml')).toBe('deploy.yml')
    expect(workflowNameOf('Deploy.YAML')).toBe('deploy.yaml')
    expect(workflowNameOf('Deploy')).toBe('deploy.yml')
    expect(workflowNameOf('.github/workflows/deploy')).toBe('.github/workflows/deploy.yml')
  })
})

describe('runTargetOf', () => {
  it('reads the pinned run shape the provider and the API share', () => {
    expect(runTargetOf({ kind: 'run', repo: REPO, runId: 42 })).toEqual({
      kind: 'run',
      repo: REPO,
      runId: 42,
    })
  })

  it('reads the selector shape', () => {
    expect(
      runTargetOf({ kind: 'selector', repo: REPO, workflow: 'deploy.yml', branch: 'main' }),
    ).toEqual({ kind: 'selector', repo: REPO, workflow: 'deploy.yml', branch: 'main' })
  })

  it('refuses a foreign host, a missing kind and a bad id', () => {
    for (const value of [
      null,
      [],
      {},
      { kind: 'run', repo: 'https://gitlab.com/o/r', runId: 1 },
      { kind: 'run', repo: REPO, runId: 0 },
      { kind: 'run', repo: REPO, runId: 1.5 },
      { kind: 'selector', repo: REPO, workflow: '', branch: 'main' },
      { kind: 'selector', repo: REPO, workflow: 'deploy.yml', branch: 3 },
      { kind: 'other', repo: REPO },
    ]) {
      expect(runTargetOf(value)).toBeNull()
    }
  })
})

const SHA = '9f2c1d4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d'
const COMMITTED_AT = '2026-11-30T10:00:00.000Z'
const COMMITTED_MS = Date.parse(COMMITTED_AT)

describe('a commit-pinned selector', () => {
  const pinnedSelector = {
    kind: 'selector',
    repo: REPO,
    workflow: 'deploy.yml',
    branch: 'release/2.0',
    sha: SHA,
    committedAt: COMMITTED_AT,
  } as const

  it('reads the stored sha and commit time', () => {
    expect(runTargetOf(pinnedSelector)).toEqual(pinnedSelector)
  })

  it('refuses a sha or commit time that is half there or malformed', () => {
    for (const extra of [
      { sha: SHA },
      { committedAt: COMMITTED_AT },
      { sha: 'abc', committedAt: COMMITTED_AT },
      { sha: SHA, committedAt: 'yesterday' },
      { sha: 3, committedAt: COMMITTED_AT },
    ]) {
      expect(
        runTargetOf({ ...pinnedSelector, sha: undefined, committedAt: undefined, ...extra }),
      ).toBeNull()
    }
  })

  it('writes the sha and the commit time in epoch milliseconds into the selector', () => {
    expect(runSelectorOf(pinnedSelector)).toBe(
      `#workflow:deploy.yml@release/2.0@${SHA}@${COMMITTED_MS}`,
    )
    expect(runTargetKey(pinnedSelector)).toBe(
      `github.com/dltech/atlas#workflow:deploy.yml@release/2.0@${SHA}@${COMMITTED_MS}`,
    )
  })

  it('round-trips through the selector, branch with slash and at sign included', () => {
    for (const branch of ['main', 'release/2.0', 'user@work/x']) {
      const target = { ...pinnedSelector, branch }
      expect(runTargetOfSelector({ repo: REPO, selector: runSelectorOf(target) })).toEqual(target)
    }
  })

  it('keeps a legacy selector without a commit readable', () => {
    expect(runTargetOfSelector({ repo: REPO, selector: '#workflow:deploy.yml@main' })).toEqual({
      kind: 'selector',
      repo: REPO,
      workflow: 'deploy.yml',
      branch: 'main',
    })
  })

  it('shows the short sha in the label and keys two commits apart', () => {
    expect(runLabelOf(pinnedSelector)).toBe('dltech/atlas deploy.yml@release/2.0 9f2c1d4')
    const newer = { ...pinnedSelector, sha: 'a'.repeat(40) }
    expect(sameRunTarget(pinnedSelector, newer)).toBe(false)
  })

  it('says what to do when the branch has no commit', () => {
    expect(noCommitError({ repo: 'o/r', branch: 'gone' })).toBe(
      'No commit found on gone in o/r. Push it first, or pass #<run id>',
    )
  })
})

describe('labels and keys', () => {
  const pinned = { kind: 'run', repo: REPO, runId: 42 } as const
  const selector = {
    kind: 'selector',
    repo: REPO,
    workflow: 'deploy.yml',
    branch: 'main',
  } as const

  it('names a pinned run by repository and id, and a selector by workflow and branch', () => {
    expect(runLabelOf(pinned)).toBe('dltech/atlas#42')
    expect(runLabelOf(selector)).toBe('dltech/atlas deploy.yml@main')
  })

  it('writes the branch-column selector the API rows carry', () => {
    expect(runSelectorOf(pinned)).toBe('#run:42')
    expect(runSelectorOf(selector)).toBe('#workflow:deploy.yml@main')
  })

  it('round-trips a selector back to its target', () => {
    for (const target of [pinned, selector]) {
      expect(runTargetOfSelector({ repo: REPO, selector: runSelectorOf(target) })).toEqual(target)
    }
  })

  it('refuses a selector it cannot read', () => {
    for (const selector of ['#run:', '#workflow:deploy.yml', 'main', '#42']) {
      expect(runTargetOfSelector({ repo: REPO, selector })).toBeNull()
    }
  })

  it('keys the two forms apart and compares them', () => {
    expect(runTargetKey(pinned)).toBe('github.com/dltech/atlas#run:42')
    expect(runTargetKey(selector)).toBe('github.com/dltech/atlas#workflow:deploy.yml@main')
    expect(sameRunTarget(pinned, { kind: 'run', repo: REPO, runId: 42 })).toBe(true)
    expect(sameRunTarget(pinned, selector)).toBe(false)
  })
})

describe('the reference nothing can resolve', () => {
  it('tells the agent what to pass instead', () => {
    expect(NO_RUN_REPOSITORY_ERROR).toContain('owner/repo#<run id>')
  })
})
