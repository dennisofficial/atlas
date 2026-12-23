import { EDefinitionOrigin } from '@dltech/atlas-core'
import { EMPTY_MCP_CONTROL } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'

import { McpClients, reasonOf } from '../clients'
import { McpUnavailableError } from '../types'
import { recordingRig } from './recording'
import { fakeDaemon } from './support'

const THROWS = [
  { label: 'an Error', thrown: new TypeError('the lease was lost'), reason: 'the lease was lost' },
  {
    label: 'an object with a message',
    thrown: { message: 'the lease was lost' },
    reason: '[object Object]',
  },
]

const connectFailureOf = async (thrown: unknown): Promise<unknown> => {
  const { ctx } = recordingRig(fakeDaemon(), {
    mcp: {
      ...EMPTY_MCP_CONTROL,
      token: async () => {
        throw thrown
      },
    },
  })
  return await new McpClients({ timeoutMs: 200 })
    .clientFor(
      async () => ({
        name: 'posthog',
        origin: EDefinitionOrigin.User,
        definedIn: 'the cloud',
        transport: { kind: 'http', url: 'https://mcp.test/mcp' },
      }),
      ctx,
    )
    .catch((error: unknown) => error)
}

describe.each(THROWS)('a token port that throws $label', ({ thrown, reason }) => {
  it('fails the connection as unavailable with that reason', async () => {
    const failure = await connectFailureOf(thrown)
    expect(failure).toBeInstanceOf(McpUnavailableError)
    expect(failure).toHaveProperty('message', reason)
  })

  it('reads the same reason outside a transport error', () => {
    expect(reasonOf(thrown)).toBe(reason)
  })
})
