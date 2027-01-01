import { EMergePolicy } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { rebasedFactoryDraftOf } from '../factory-draft'
import { factorySetupDraftOf, withJobChanged, withRepositoryPolicy } from '../factory-setup'
import { viewOf } from './fixtures'

const harbor = { repo: 'acme/harbor', policy: EMergePolicy.Manual }
const lumen = { repo: 'acme/lumen', policy: EMergePolicy.Manual }

describe('an edited setup over a newer view', () => {
  const fresh = factorySetupDraftOf(viewOf({ repositories: [] }))

  it('is the fresh draft before any edit', () => {
    expect(rebasedFactoryDraftOf({ fresh, edited: null })).toBe(fresh)
  })

  it('keeps the edits and takes a repository connected since', () => {
    const edited = withJobChanged({ draft: fresh, key: 'docs', patch: { enabled: true } })
    const newer = factorySetupDraftOf(viewOf({ repositories: [harbor] }))
    const rebased = rebasedFactoryDraftOf({ fresh: newer, edited })
    expect(rebased.repositories).toEqual([harbor])
    expect(rebased.jobs).toEqual(edited.jobs)
  })

  it('keeps a merge policy the operator chose and drops a removed repository', () => {
    const connected = factorySetupDraftOf(viewOf({ repositories: [harbor, lumen] }))
    const edited = withRepositoryPolicy({
      draft: connected,
      repo: harbor.repo,
      policy: EMergePolicy.WhenGreen,
    })
    const newer = factorySetupDraftOf(viewOf({ repositories: [harbor] }))
    expect(rebasedFactoryDraftOf({ fresh: newer, edited }).repositories).toEqual([
      { repo: harbor.repo, policy: EMergePolicy.WhenGreen },
    ])
  })
})
