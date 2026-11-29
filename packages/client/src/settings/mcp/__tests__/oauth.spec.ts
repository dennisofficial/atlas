import { describe, expect, it } from 'bun:test'

import { EReturnResult } from '@dltech/atlas-core'
import { EMcpOauthGrantStatus, EMcpServerSource, type McpOauthServer } from '@dltech/atlas-wire/web'

import {
  EMcpAuthState,
  authStateOf,
  cloudServerOf,
  mcpOauthScreenOf,
  mcpOauthServersInputOf,
  mcpResultMessageOf,
  mcpServerLabelOf,
} from '../oauth'

const URL_A = 'https://mcp.example.com/mcp'

const serverOf = (
  overrides: Partial<McpOauthServer> & Pick<McpOauthServer, 'name' | 'source'>,
): McpOauthServer => ({
  id: `srv_${overrides.name}`,
  url: URL_A,
  status: EMcpOauthGrantStatus.None,
  ...overrides,
})

const CLOUD_A = serverOf({
  name: 'posthog',
  source: EMcpServerSource.Cloud,
  status: EMcpOauthGrantStatus.Connected,
})

describe('cloudServerOf', () => {
  it('finds the cloud server by name', () => {
    expect(cloudServerOf([CLOUD_A], 'posthog')).toBe(CLOUD_A)
  })

  it('returns undefined when the name is absent', () => {
    expect(cloudServerOf([CLOUD_A], 'missing')).toBeUndefined()
    expect(cloudServerOf([], 'posthog')).toBeUndefined()
  })
})

describe('authStateOf', () => {
  it('maps grant statuses to row states', () => {
    expect(authStateOf(CLOUD_A)).toBe(EMcpAuthState.SignedIn)
    expect(
      authStateOf(
        serverOf({
          name: 'expired',
          source: EMcpServerSource.Cloud,
          status: EMcpOauthGrantStatus.Expired,
        }),
      ),
    ).toBe(EMcpAuthState.SignInAgain)
    expect(authStateOf(serverOf({ name: 'new', source: EMcpServerSource.Cloud }))).toBe(
      EMcpAuthState.SignIn,
    )
  })

  it('defaults to SignIn when the server row is missing', () => {
    expect(authStateOf(undefined)).toBe(EMcpAuthState.SignIn)
  })
})

describe('mcpServerLabelOf', () => {
  it('names the server by its host', () => {
    expect(mcpServerLabelOf(URL_A)).toBe('mcp.example.com')
  })

  it('falls back when the url cannot be read', () => {
    expect(mcpServerLabelOf('not a url')).toBe('the server')
  })
})

describe('mcpResultMessageOf', () => {
  it('announces a sign-in that connected', () => {
    expect(
      mcpResultMessageOf({
        label: 'mcp.example.com',
        outcome: { result: EReturnResult.Connected },
      }),
    ).toEqual({ ok: true, message: 'Signed in to mcp.example.com' })
  })

  it('names the reason a sign-in failed', () => {
    expect(
      mcpResultMessageOf({
        label: 'mcp.example.com',
        outcome: { result: EReturnResult.Failed, reason: 'expired' },
      }),
    ).toEqual({ ok: false, message: "Couldn't sign in to mcp.example.com: expired" })
  })

  it('leaves out a blank reason', () => {
    expect(
      mcpResultMessageOf({ label: 'the server', outcome: { result: EReturnResult.Failed } }),
    ).toEqual({ ok: false, message: "Couldn't sign in to the server" })
  })
})

describe('mcpOauthServersInputOf', () => {
  it('names the scope of the server list it asks for', () => {
    expect(mcpOauthServersInputOf({ kind: 'project', projectId: 'proj_1' })).toEqual({
      projectId: 'proj_1',
    })
    expect(mcpOauthServersInputOf({ kind: 'group', groupId: 'grp_1' })).toEqual({
      groupId: 'grp_1',
    })
    expect(mcpOauthServersInputOf({ kind: 'user' })).toEqual({})
  })
})

describe('mcpOauthScreenOf', () => {
  it('sends the sign-in back to the page that began it', () => {
    expect(mcpOauthScreenOf({ kind: 'user' })).toEqual({ kind: 'settings', scope: 'user' })
    expect(mcpOauthScreenOf({ kind: 'project', projectId: 'proj_1' })).toEqual({
      kind: 'settings',
      scope: 'project',
      id: 'proj_1',
    })
    expect(mcpOauthScreenOf({ kind: 'group', groupId: 'grp_1' })).toEqual({
      kind: 'settings',
      scope: 'group',
      id: 'grp_1',
    })
  })
})
