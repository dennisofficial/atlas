import { describe, expect, it } from 'bun:test'

import {
  githubCloneUrlOf,
  gitBranchSchema,
  githubRepoSchema,
  MAX_ADDITIONAL_REPOS,
  MAX_PROJECT_NAME_LENGTH,
  MAX_PROJECT_PHOTO_UPLOAD_BYTES,
  projectMoveSchema,
  projectPhotoSetSchema,
  projectRepoSchema,
  projectSchema,
  projectWorkspaceSchema,
} from '../project-wire'

describe('project wire', () => {
  it('accepts owner/repo and rejects anything else', () => {
    expect(githubRepoSchema.safeParse('octocat/Hello-World').success).toBe(true)
    expect(githubRepoSchema.safeParse('octocat/Hello.World_2').success).toBe(true)
    for (const bad of ['not a repo', 'octocat', 'a/b/c', '/repo', 'owner/', 'o/r;rm -rf']) {
      expect(githubRepoSchema.safeParse(bad).success).toBe(false)
    }
  })

  it('rejects a repo segment made only of dots and accepts dotted names', () => {
    for (const bad of ['o/.', 'o/..', 'o/...']) {
      expect(githubRepoSchema.safeParse(bad).success).toBe(false)
    }
    for (const good of ['o/.github', 'o/a.b']) {
      expect(githubRepoSchema.safeParse(good).success).toBe(true)
    }
  })

  it('accepts ordinary branches and rejects a leading dash', () => {
    expect(gitBranchSchema.safeParse('release/1.0').success).toBe(true)
    expect(gitBranchSchema.safeParse('test-branch').success).toBe(true)
    expect(gitBranchSchema.safeParse('-branch').success).toBe(false)
    expect(gitBranchSchema.safeParse('--upload-pack=x').success).toBe(false)
    expect(gitBranchSchema.safeParse('has space').success).toBe(false)
  })

  it('makes a repo entry branch optional but validated', () => {
    expect(projectRepoSchema.safeParse({ repo: 'octocat/Spoon-Knife' }).success).toBe(true)
    expect(projectRepoSchema.safeParse({ repo: 'octocat/Spoon-Knife', branch: '-x' }).success).toBe(
      false,
    )
  })

  it('parses a workspace with null repo, branch and token', () => {
    const parsed = projectWorkspaceSchema.safeParse({
      projectId: 'p',
      repo: null,
      baseBranch: null,
      additionalRepos: [],
      githubToken: null,
    })

    expect(parsed.success).toBe(true)
  })

  it('builds the https clone url and caps extras at ten', () => {
    expect(githubCloneUrlOf('octocat/Hello-World')).toBe(
      'https://github.com/octocat/Hello-World.git',
    )
    expect(MAX_ADDITIONAL_REPOS).toBe(10)
    expect(MAX_PROJECT_NAME_LENGTH).toBe(100)
  })

  it('parses a project from an older server without photoUrl', () => {
    const base = {
      id: 'p',
      name: 'atlas',
      repo: null,
      baseBranch: null,
      additionalRepos: [],
      groupId: null,
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
    }
    expect(projectSchema.parse(base).photoUrl).toBeUndefined()
    expect(projectSchema.parse({ ...base, photoUrl: null }).photoUrl).toBeNull()
  })

  it('moves a project before another or to the end', () => {
    expect(projectMoveSchema.safeParse({ projectId: 'a', beforeProjectId: null }).success).toBe(
      true,
    )
    expect(projectMoveSchema.safeParse({ projectId: 'a', beforeProjectId: 'b' }).success).toBe(true)
    expect(projectMoveSchema.safeParse({ projectId: 'a' }).success).toBe(false)
  })

  it('takes a base64 photo up to the upload cap', () => {
    const encodedOf = (bytes: number) => Buffer.from(new Uint8Array(bytes)).toString('base64')
    const at = (bytes: number) =>
      projectPhotoSetSchema.safeParse({ projectId: 'p', data: encodedOf(bytes) }).success
    expect(at(MAX_PROJECT_PHOTO_UPLOAD_BYTES - 1)).toBe(true)
    expect(at(MAX_PROJECT_PHOTO_UPLOAD_BYTES)).toBe(true)
    expect(at(MAX_PROJECT_PHOTO_UPLOAD_BYTES + 1)).toBe(false)
    expect(at(MAX_PROJECT_PHOTO_UPLOAD_BYTES + 2)).toBe(false)
    expect(at(MAX_PROJECT_PHOTO_UPLOAD_BYTES + 3)).toBe(false)
    expect(projectPhotoSetSchema.safeParse({ projectId: 'p', data: 'not base64!' }).success).toBe(
      false,
    )
  })
})

describe('github vocabulary re-exports', () => {
  it('re-exports the core github vocabulary unchanged', async () => {
    const core = await import('@dltech/atlas-core')
    const wire = await import('../index')
    const web = await import('../web/index')
    for (const name of [
      'GITHUB_REPO_PATTERN',
      'ERepoTracking',
      'ERepoTreeEntryKind',
      'githubRepoSummarySchema',
      'projectRepoTreeSchema',
      'EGithubPollStatus',
      'githubPollResultSchema',
      'githubPrStateSchema',
      'githubPrStreamFrameSchema',
    ] as const) {
      expect(wire[name]).toBe(core[name])
      expect(web[name]).toBe(core[name])
    }
  })
})
