import { describe, expect, it } from 'bun:test'

import {
  canContinueFromRepository,
  canCreateProject,
  draftAdditionalReposOf,
  draftRepoOf,
  draftRepositoryPatchOf,
  emptyProjectDraft,
  EProjectNameError,
  nextProjectStep,
  previousProjectStep,
  projectNameErrorOf,
  projectNameOf,
  projectSaveBodyOf,
  projectStepPosition,
  suggestedProjectNameOf,
} from '../new-project-draft'
import { ENewProjectStep, EProjectSource } from '../new-project-types'

const EXISTING = { ...emptyProjectDraft(), repo: 'compai/csa' }
const PROJECTS = [{ name: 'comp-v3' }, { name: 'scratch' }]

describe('projectNameErrorOf', () => {
  it('flags an empty name', () => {
    expect(projectNameErrorOf({ name: '  ', projects: PROJECTS })).toBe(EProjectNameError.Empty)
  })

  it('flags a name over the API limit', () => {
    const name = 'x'.repeat(101)
    expect(projectNameErrorOf({ name, projects: PROJECTS })).toBe(EProjectNameError.TooLong)
  })

  it('flags a duplicate, ignoring case', () => {
    expect(projectNameErrorOf({ name: 'COMP-V3', projects: PROJECTS })).toBe(
      EProjectNameError.Duplicate,
    )
  })

  it('allows an unused name', () => {
    expect(projectNameErrorOf({ name: 'comp-v4', projects: PROJECTS })).toBeNull()
  })
})

describe('draft helpers', () => {
  it('reads the repo and suggests a name from it', () => {
    expect(draftRepoOf(EXISTING)).toBe('compai/csa')
    expect(suggestedProjectNameOf(EXISTING)).toBe('csa')
  })
})

describe('projectNameOf', () => {
  it('suggests the repository name until the name is touched', () => {
    expect(projectNameOf({ ...EXISTING, name: 'typed' })).toBe('csa')
    expect(projectNameOf({ ...EXISTING, name: 'typed', nameTouched: true })).toBe('typed')
    expect(projectNameOf({ ...EXISTING, name: '', nameTouched: true })).toBe('')
  })

  it('keeps the typed name when there is no repository to suggest from', () => {
    const draft = { ...EXISTING, source: EProjectSource.NoRepo, name: 'scratch' }
    expect(projectNameOf(draft)).toBe('scratch')
  })
})

describe('draftRepositoryPatchOf', () => {
  it('picks the repository, fills the query, and resets the branch', () => {
    expect(draftRepositoryPatchOf('compai/csa')).toEqual({
      repo: 'compai/csa',
      repoQuery: 'compai/csa',
      branch: null,
    })
  })
})

describe('canCreateProject', () => {
  const ready = { draft: EXISTING, projects: PROJECTS, submitting: false }
  const fresh = { projectId: null }

  it('allows a valid draft', () => {
    expect(canCreateProject({ ...ready, submission: fresh })).toBe(true)
  })

  it('blocks while submitting', () => {
    expect(canCreateProject({ ...ready, submitting: true, submission: fresh })).toBe(false)
    expect(
      canCreateProject({ ...ready, submitting: true, submission: { projectId: 'project-1' } }),
    ).toBe(false)
  })

  it('blocks a duplicate name', () => {
    const draft = { ...EXISTING, name: 'Scratch', nameTouched: true }
    expect(canCreateProject({ ...ready, draft, submission: fresh })).toBe(false)
  })

  it('blocks a bad secret', () => {
    const draft = { ...EXISTING, secrets: [{ name: '2TOKEN', value: 'x' }] }
    expect(canCreateProject({ ...ready, draft, submission: fresh })).toBe(false)
  })

  it('blocks a bad additional repository', () => {
    const draft = { ...EXISTING, additionalRepos: ['gitlab.com/a/b'] }
    expect(canCreateProject({ ...ready, draft, submission: fresh })).toBe(false)
  })

  it('blocks an existing-repository draft with no repository picked', () => {
    const draft = { ...emptyProjectDraft(), name: 'fresh', nameTouched: true }
    expect(canCreateProject({ ...ready, draft, submission: fresh })).toBe(false)
  })

  it('allows a no-repository draft with no repository', () => {
    const draft = { ...emptyProjectDraft(), source: EProjectSource.NoRepo, name: 'fresh' }
    expect(canCreateProject({ ...ready, draft, submission: fresh })).toBe(true)
  })

  it('allows a retry once the project exists, even with no repository', () => {
    expect(
      canCreateProject({
        ...ready,
        draft: emptyProjectDraft(),
        submission: { projectId: 'project-1' },
      }),
    ).toBe(true)
  })

  it('allows a retry once the project exists, even with a bad name', () => {
    const draft = { ...EXISTING, name: '', nameTouched: true }
    expect(canCreateProject({ ...ready, draft, submission: { projectId: 'project-1' } })).toBe(true)
  })
})

describe('canContinueFromRepository', () => {
  it('requires a picked repository', () => {
    expect(canContinueFromRepository(emptyProjectDraft())).toBe(false)
    expect(canContinueFromRepository(EXISTING)).toBe(true)
  })
})

describe('step navigation', () => {
  it('skips the repository step when there is no repository', () => {
    expect(nextProjectStep({ step: ENewProjectStep.Source, source: EProjectSource.NoRepo })).toBe(
      ENewProjectStep.Details,
    )
    expect(
      previousProjectStep({ step: ENewProjectStep.Details, source: EProjectSource.NoRepo }),
    ).toBe(ENewProjectStep.Source)
    expect(
      projectStepPosition({ step: ENewProjectStep.Details, source: EProjectSource.NoRepo }),
    ).toEqual({
      current: 2,
      total: 2,
    })
  })

  it('walks all three steps for a repository source', () => {
    expect(nextProjectStep({ step: ENewProjectStep.Source, source: EProjectSource.Existing })).toBe(
      ENewProjectStep.Repository,
    )
    expect(
      nextProjectStep({ step: ENewProjectStep.Repository, source: EProjectSource.Existing }),
    ).toBe(ENewProjectStep.Details)
    expect(
      previousProjectStep({ step: ENewProjectStep.Details, source: EProjectSource.Existing }),
    ).toBe(ENewProjectStep.Repository)
    expect(
      projectStepPosition({ step: ENewProjectStep.Details, source: EProjectSource.Existing }),
    ).toEqual({ current: 3, total: 3 })
  })
})

describe('projectSaveBodyOf', () => {
  it('sends the repo, a null base branch for the default branch, and a trimmed description', () => {
    const draft = { ...EXISTING, description: '  Slack triage  ' }
    expect(projectSaveBodyOf({ draft, name: ' csa-2 ' })).toEqual({
      name: 'csa-2',
      repo: 'compai/csa',
      baseBranch: null,
      additionalRepos: [],
      description: 'Slack triage',
    })
  })

  it('sends the chosen branch', () => {
    const draft = { ...EXISTING, branch: 'staging' }
    expect(projectSaveBodyOf({ draft, name: 'x' }).baseBranch).toBe('staging')
  })

  it('has no repo and no branch for NoRepo', () => {
    const draft = { ...EXISTING, source: EProjectSource.NoRepo, branch: 'staging' }
    const body = projectSaveBodyOf({ draft, name: 'x' })
    expect(body.repo).toBeNull()
    expect(body.baseBranch).toBeNull()
  })
})

describe('draftAdditionalReposOf', () => {
  it('normalizes pasted links and skips blank rows', () => {
    const draft = {
      ...EXISTING,
      additionalRepos: ['https://github.com/compai/docs.git', '  ', 'compai/api'],
    }
    expect(draftAdditionalReposOf(draft)).toEqual(['compai/docs', 'compai/api'])
    expect(projectSaveBodyOf({ draft, name: 'x' }).additionalRepos).toEqual([
      { repo: 'compai/docs' },
      { repo: 'compai/api' },
    ])
  })

  it('rejects an unparseable row', () => {
    expect(draftAdditionalReposOf({ ...EXISTING, additionalRepos: ['gitlab.com/a/b'] })).toBeNull()
  })

  it('rejects a repo name that clashes with the main repo or another row', () => {
    expect(draftAdditionalReposOf({ ...EXISTING, additionalRepos: ['other/csa'] })).toBeNull()
    expect(
      draftAdditionalReposOf({ ...EXISTING, additionalRepos: ['a/docs', 'b/DOCS'] }),
    ).toBeNull()
  })

  it('sends none when there is no main repository', () => {
    const draft = { ...EXISTING, source: EProjectSource.NoRepo, additionalRepos: ['a/b'] }
    expect(projectSaveBodyOf({ draft, name: 'x' }).additionalRepos).toEqual([])
  })
})

describe('creation scope', () => {
  it('does not submit secrets, ship behavior, or sandbox settings as project fields', () => {
    const draft = { ...EXISTING, secrets: [{ name: 'TOKEN', value: 'private' }] }
    const body = projectSaveBodyOf({ draft, name: 'x' })
    expect(body).not.toHaveProperty('secrets')
    expect(body).not.toHaveProperty('shipBehavior')
    expect(body).not.toHaveProperty('vcpus')
    expect(body).not.toHaveProperty('setupScript')
  })
})
