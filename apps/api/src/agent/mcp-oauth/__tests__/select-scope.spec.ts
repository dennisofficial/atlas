import { describe, expect, it } from 'bun:test'

import { selectScope } from '../discovery-documents'
import type { AuthorizationServerMetadata, ProtectedResourceMetadata } from '../types'

const authorizationServerMetadata = (scopes?: string[]): AuthorizationServerMetadata => ({
  authorization_endpoint: 'https://auth.example.com/authorize',
  token_endpoint: 'https://auth.example.com/token',
  ...(scopes === undefined ? {} : { scopes_supported: scopes }),
})

const protectedResourceMetadata = (scopes: string[]): ProtectedResourceMetadata => ({
  resource: 'https://mcp.example.com',
  authorization_servers: ['https://auth.example.com'],
  scopes_supported: scopes,
})

describe('selectScope', () => {
  it('asks for a refresh token when the authorization server offers one by scope', () => {
    expect(
      selectScope({
        challengeScope: 'servers:read servers:write',
        authorizationServerMetadata: authorizationServerMetadata([
          'servers:read',
          'servers:write',
          'offline_access',
        ]),
      }),
    ).toBe('servers:read servers:write offline_access')
  })

  it('adds it to the scopes of the protected resource too', () => {
    expect(
      selectScope({
        protectedResourceMetadata: protectedResourceMetadata(['read']),
        authorizationServerMetadata: authorizationServerMetadata(['read', 'offline_access']),
      }),
    ).toBe('read offline_access')
  })

  it('does not repeat it when the server already names it', () => {
    expect(
      selectScope({
        protectedResourceMetadata: protectedResourceMetadata(['read', 'offline_access']),
        authorizationServerMetadata: authorizationServerMetadata(['read', 'offline_access']),
      }),
    ).toBe('read offline_access')
  })

  it('does not ask a server that does not offer it', () => {
    expect(
      selectScope({
        challengeScope: 'read',
        authorizationServerMetadata: authorizationServerMetadata(['read']),
      }),
    ).toBe('read')
    expect(
      selectScope({
        challengeScope: 'read',
        authorizationServerMetadata: authorizationServerMetadata(),
      }),
    ).toBe('read')
  })

  it('leaves the scope out when the server names none, so its defaults still apply', () => {
    expect(
      selectScope({
        authorizationServerMetadata: authorizationServerMetadata(['read', 'offline_access']),
      }),
    ).toBeUndefined()
  })
})
