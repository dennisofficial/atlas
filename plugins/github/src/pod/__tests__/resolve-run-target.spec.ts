import { describe, expect, it } from 'bun:test'

import {
  GITHUB_EVENT_RUN_ERROR,
  noCommitError,
  noWorkflowError,
  NO_RUN_ERROR,
  NO_RUN_FOR_PUSH_ERROR,
  NO_RUN_REPOSITORY_ERROR,
  UNRECOGNIZED_RUN_ERROR,
  unlistedRunsError,
} from '../../core'
import { resolveRunTarget } from '../resolve-target'
import {
  exec,
  rig,
  NAME,
  HEAD,
  DEFAULT_BRANCH,
  LATEST,
  SHA,
  HEAD_SHA,
  tipArgv,
  tipArgvFor,
  tipAnswer,
  HEAD_RUN,
  workflowsArgv,
  workflowsAnswer,
} from './workflow-run-rig'

describe('resolveRunTarget', () => {
  it('takes a run in another repository without reading its status', async () => {
    const { ctx, calls } = rig({})
    expect(await resolveRunTarget({ ctx, input: 'Dltech/Atlas#9' })).toEqual({
      target: { kind: 'run', repo: 'github.com/dltech/atlas', runId: 9 },
      label: 'dltech/atlas#9',
    })
    expect(
      await resolveRunTarget({ ctx, input: 'https://github.com/o/r/actions/runs/12/job/3' }),
    ).toMatchObject({ target: { kind: 'run', repo: 'github.com/o/r', runId: 12 } })
    expect(calls).toEqual([])
  })

  it('takes a bare run id from the checkout repository', async () => {
    const { ctx } = rig({ [NAME]: exec('o/r') })
    expect(await resolveRunTarget({ ctx, input: '#42' })).toEqual({
      target: { kind: 'run', repo: 'github.com/o/r', runId: 42 },
      label: 'o/r#42',
    })
  })

  it('resolves a blank target to the newest run of this push', async () => {
    const { ctx, calls } = rig({
      [NAME]: exec('Dltech/Atlas'),
      [HEAD_SHA]: exec(SHA),
      [HEAD_RUN]: exec('[{"databaseId":77,"name":"deploy"}]'),
    })
    expect(await resolveRunTarget({ ctx, input: '' })).toMatchObject({
      target: { kind: 'run', repo: 'github.com/dltech/atlas', runId: 77 },
    })
    expect(calls).toContain(HEAD_RUN)
    expect(calls).not.toContain(LATEST)
  })

  it('refuses a blank target when this push has no run yet', async () => {
    const { ctx } = rig({ [NAME]: exec('o/r'), [HEAD_SHA]: exec(SHA), [HEAD_RUN]: exec('[]') })

    expect(await resolveRunTarget({ ctx, input: '' })).toEqual({ error: NO_RUN_FOR_PUSH_ERROR })
  })

  it('says what gh answered when the runs cannot be listed', async () => {
    const denied = 'HTTP 403: Resource not accessible by integration'
    const { ctx } = rig({
      [NAME]: exec('o/r'),
      [HEAD_SHA]: exec(SHA),
      [HEAD_RUN]: exec(denied, 1),
    })

    expect(await resolveRunTarget({ ctx, input: '' })).toEqual({
      error: unlistedRunsError(denied),
    })
    expect(unlistedRunsError(denied)).toContain(denied)
    expect(unlistedRunsError(denied)).toContain('<workflow>@<branch>')
  })

  it('falls back to the newest run of the checkout when HEAD cannot be read', async () => {
    const { ctx } = rig({
      [NAME]: exec('Dltech/Atlas'),
      [HEAD_SHA]: exec('fatal: not a git repository', 128),
      [LATEST]: exec('[{"databaseId":77,"name":"deploy"}]'),
    })
    expect(await resolveRunTarget({ ctx, input: '' })).toMatchObject({
      target: { kind: 'run', repo: 'github.com/dltech/atlas', runId: 77 },
    })
  })

  it('refuses a blank target with NO_RUN_ERROR when the checkout has no run', async () => {
    const { ctx } = rig({
      [NAME]: exec('o/r'),
      [HEAD_SHA]: exec('fatal: not a git repository', 128),
      [LATEST]: exec('[]'),
    })
    expect(await resolveRunTarget({ ctx, input: '' })).toEqual({ error: NO_RUN_ERROR })
  })

  it('refuses a blank target when the repository cannot be read', async () => {
    const { ctx } = rig({})
    expect(await resolveRunTarget({ ctx, input: '' })).toEqual({ error: NO_RUN_REPOSITORY_ERROR })
  })

  it('resolves a selector with an explicit branch to the tip of that branch', async () => {
    const { ctx, calls } = rig({ [NAME]: exec('o/r'), [tipArgv('main')]: tipAnswer() })
    expect(await resolveRunTarget({ ctx, input: 'Deploy@main' })).toEqual({
      target: {
        kind: 'selector',
        repo: 'github.com/o/r',
        workflow: 'deploy.yml',
        branch: 'main',
        sha: SHA,
        committedAt: '2026-11-30T10:00:00.000Z',
      },
      label: 'o/r deploy.yml@main 9f2c1d4',
    })
    expect(calls[0]).toBe(NAME)
    expect(calls[1]).toBe(tipArgv('main'))
  })

  it('url-encodes a branch with a slash when it reads the tip', async () => {
    const { ctx, calls } = rig({ [NAME]: exec('o/r'), [tipArgv('release/2.0')]: tipAnswer() })
    await resolveRunTarget({ ctx, input: 'deploy.yml@release/2.0' })
    expect(calls[1]).toContain('commits/release%2F2.0 ')
  })

  it('refuses a selector whose branch has no readable commit', async () => {
    const { ctx } = rig({ [NAME]: exec('o/r') })
    expect(await resolveRunTarget({ ctx, input: 'deploy.yml@gone' })).toEqual({
      error: noCommitError({ repo: 'o/r', branch: 'gone' }),
    })
    const garbled = rig({ [NAME]: exec('o/r'), [tipArgv('gone')]: exec('{"sha":"abc"}') })
    expect(await resolveRunTarget({ ctx: garbled.ctx, input: 'deploy.yml@gone' })).toEqual({
      error: noCommitError({ repo: 'o/r', branch: 'gone' }),
    })
  })

  it('takes a selector branch from the checkout pull request, then the default branch', async () => {
    const fromHead = rig({
      [NAME]: exec('o/r'),
      [HEAD]: exec('release/2.0'),
      [tipArgv('release/2.0')]: tipAnswer(),
    })
    expect(await resolveRunTarget({ ctx: fromHead.ctx, input: 'deploy.yml' })).toMatchObject({
      target: { kind: 'selector', workflow: 'deploy.yml', branch: 'release/2.0' },
    })

    const fromDefault = rig({
      [NAME]: exec('o/r'),
      [DEFAULT_BRANCH]: exec('main'),
      [tipArgv('main')]: tipAnswer(),
    })
    expect(await resolveRunTarget({ ctx: fromDefault.ctx, input: 'deploy.yml' })).toMatchObject({
      target: { kind: 'selector', workflow: 'deploy.yml', branch: 'main' },
    })
  })

  it('refuses a selector the checkout cannot place in a repository', async () => {
    const { ctx } = rig({})
    expect(await resolveRunTarget({ ctx, input: 'deploy.yml@main' })).toEqual({
      error: GITHUB_EVENT_RUN_ERROR,
    })
  })

  it('refuses a reference that names no run', async () => {
    const { ctx } = rig({})
    expect(await resolveRunTarget({ ctx, input: 'not a run' })).toEqual({
      error: UNRECOGNIZED_RUN_ERROR,
    })
  })

  it('takes a repo-qualified selector from the repository it names', async () => {
    const { ctx, calls } = rig({
      [tipArgvFor({ repo: 'trycompai/comp-v2', branch: 'main' })]: tipAnswer(),
      [workflowsArgv('trycompai/comp-v2')]: workflowsAnswer([
        { name: 'Deploy', path: '.github/workflows/deploy.yml' },
      ]),
    })
    expect(await resolveRunTarget({ ctx, input: 'trycompai/comp-v2 Deploy@main' })).toEqual({
      target: {
        kind: 'selector',
        repo: 'github.com/trycompai/comp-v2',
        workflow: 'deploy.yml',
        branch: 'main',
        sha: SHA,
        committedAt: '2026-11-30T10:00:00.000Z',
      },
      label: 'trycompai/comp-v2 deploy.yml@main 9f2c1d4',
    })
    expect(calls).not.toContain(NAME)
  })

  it('accepts a selector that matches a workflow by its file basename', async () => {
    const { ctx } = rig({
      [NAME]: exec('o/r'),
      [tipArgv('main')]: tipAnswer(),
      [workflowsArgv('o/r')]: workflowsAnswer([
        { name: 'Continuous integration', path: '.github/workflows/ci.yml' },
      ]),
    })
    expect(await resolveRunTarget({ ctx, input: 'ci.yml@main' })).toMatchObject({
      target: { kind: 'selector', workflow: 'ci.yml', branch: 'main' },
    })
  })

  it('accepts a selector whose workflow sits on a later page of the workflow list', async () => {
    const page = Array.from({ length: 30 }, (_unused, index) => ({
      name: `Workflow ${index}`,
      path: `.github/workflows/w${index}.yml`,
    }))
    const { ctx, calls } = rig({
      [NAME]: exec('o/r'),
      [tipArgv('main')]: tipAnswer(),
      [workflowsArgv('o/r')]: workflowsAnswer([
        ...page,
        { name: 'Deploy production', path: '.github/workflows/deploy.yml' },
      ]),
    })
    expect(await resolveRunTarget({ ctx, input: 'deploy.yml@main' })).toMatchObject({
      target: { kind: 'selector', workflow: 'deploy.yml', branch: 'main' },
    })
    expect(calls).toContain(workflowsArgv('o/r'))
  })

  it('refuses a selector whose workflow the repository does not have, naming the ones it has', async () => {
    const { ctx } = rig({
      [NAME]: exec('o/r'),
      [tipArgv('main')]: tipAnswer(),
      [workflowsArgv('o/r')]: workflowsAnswer([
        { name: 'CI', path: '.github/workflows/ci.yml' },
        { name: 'Release runner template', path: '.github/workflows/release.yml' },
      ]),
    })
    expect(await resolveRunTarget({ ctx, input: 'Migrate production@main' })).toEqual({
      error: noWorkflowError({
        repo: 'o/r',
        workflow: 'migrate production.yml',
        names: ['CI', 'Release runner template'],
      }),
    })
  })

  it('subscribes a selector when the workflow list cannot be read', async () => {
    const { ctx } = rig({ [NAME]: exec('o/r'), [tipArgv('main')]: tipAnswer() })
    expect(await resolveRunTarget({ ctx, input: 'Deploy@main' })).toMatchObject({
      target: { kind: 'selector', workflow: 'deploy.yml', branch: 'main' },
    })
  })
})
