import { describe, expect, it } from 'bun:test'

import { platformCredentialsOf } from '../platform-credentials'

describe('platformCredentialsOf', () => {
  it('reads the agent37 api key from the env', () => {
    expect(
      platformCredentialsOf({
        env: {
          agent37: {
            apiKey: 'a37-key',
            template: 'atlas-sandbox@3',
            resources: { cpu: 2, memory: 4, disk: 20 },
          },
        },
      }),
    ).toEqual({ apiKey: 'a37-key' })
  })

  it('reports the platform gap when the env holds no credential', () => {
    expect(platformCredentialsOf({ env: { agent37: null } })).toEqual({
      configured: false,
      gap: 'platform-credential',
    })
  })
})
