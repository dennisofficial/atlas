import { describe, expect, it } from 'bun:test'

import { tryRestFill } from './github-delivery-fill'
import { REST_FIELDS } from './github-delivery.fixture'
import type { GithubUserReads } from './github-user-reads'

describe('tryRestFill', () => {
  it('dates a read that hands over no mergeability by the start of the request', async () => {
    let answeredAt = 0
    const reads = {
      readPullRequest: async () => {
        await Bun.sleep(20)
        answeredAt = Date.now()

        return REST_FIELDS
      },
    } as unknown as GithubUserReads

    const fill = await tryRestFill({
      reads,
      logger: { warn: () => undefined } as never,
      token: 't',
      owner: 'compai',
      repo: 'app',
      prNumber: 42,
    })

    const updatedAt = fill.kind === 'filled' ? fill.fields.updatedAt.getTime() : Number.NaN
    expect(answeredAt - updatedAt).toBeGreaterThanOrEqual(15)
  })
})
