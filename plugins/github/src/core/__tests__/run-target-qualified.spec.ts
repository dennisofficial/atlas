import { describe, expect, it } from 'bun:test'

import { parseRunTargetInput } from '../run-target'

describe('parseRunTargetInput repo-qualified selectors', () => {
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
})
