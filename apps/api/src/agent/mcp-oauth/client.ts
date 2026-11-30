import { chooseClientRegistration, EClientRegistration } from './client-choice'
import {
  ATLAS_CLIENT_NAME,
  ATLAS_GRANT_TYPES,
  ATLAS_RESPONSE_TYPES,
  ATLAS_TOKEN_AUTH_METHOD,
} from './client-metadata'
import { EOAuthFailure, OAuthError, parseOAuthErrorBody } from './errors'
import { unsealJson, type JsonCipher } from './seal'
import { sealedGrantSchema, type ClientInformation, type OAuthFetch } from './types'
import type { McpServerGrantRow } from './types'

const numberOr = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const parseClientInformation = (raw: unknown): ClientInformation | undefined => {
  if (typeof raw !== 'object' || raw === null) return undefined
  const body = raw as {
    client_id?: unknown
    client_secret?: unknown
    client_id_issued_at?: unknown
    client_secret_expires_at?: unknown
  }
  if (typeof body.client_id !== 'string' || body.client_id.length === 0) return undefined
  const issuedAt = numberOr(body.client_id_issued_at)
  const expiresAt = numberOr(body.client_secret_expires_at)
  return {
    clientId: body.client_id,
    ...(typeof body.client_secret === 'string' ? { clientSecret: body.client_secret } : {}),
    ...(issuedAt === undefined ? {} : { clientIdIssuedAt: issuedAt }),
    ...(expiresAt === undefined ? {} : { clientSecretExpiresAt: expiresAt }),
  }
}

export const registerClient = async (args: {
  registrationEndpoint: string
  redirectUri: string
  scope?: string | undefined
  fetch: OAuthFetch
}): Promise<ClientInformation> => {
  const requestBody = {
    redirect_uris: [args.redirectUri],
    client_name: ATLAS_CLIENT_NAME,
    client_uri: 'https://github.com/dennisofficial/atlas',
    grant_types: ATLAS_GRANT_TYPES,
    response_types: ATLAS_RESPONSE_TYPES,
    token_endpoint_auth_method: ATLAS_TOKEN_AUTH_METHOD,
    ...(args.scope === undefined ? {} : { scope: args.scope }),
  }
  const response = await args.fetch(args.registrationEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(requestBody),
  })
  const raw: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const errorBody = parseOAuthErrorBody(raw)
    throw new OAuthError({
      failure: EOAuthFailure.RegistrationFailed,
      message:
        errorBody?.errorDescription ?? `the registration endpoint answered HTTP ${response.status}`,
      ...(errorBody === undefined ? {} : { code: errorBody.error }),
      status: response.status,
    })
  }
  const client = parseClientInformation(raw)
  if (client === undefined) {
    throw new OAuthError({
      failure: EOAuthFailure.RegistrationFailed,
      message: 'the registration response carries no client_id',
    })
  }
  return client
}

const reusableClientOf = (args: {
  row: McpServerGrantRow
  cipher: JsonCipher
  nowMs: number
  redirectUri: string
  tokenEndpoint: string
}): ClientInformation | undefined => {
  if (args.row.oauthSealed === null) return undefined
  try {
    const grant = unsealJson({
      cipher: args.cipher,
      sealed: args.row.oauthSealed,
      schema: sealedGrantSchema,
    })
    const secretExpiresAt = grant.clientInfo.clientSecretExpiresAt
    const secretExpired =
      secretExpiresAt !== undefined && secretExpiresAt > 0 && secretExpiresAt * 1000 <= args.nowMs
    const matches =
      grant.redirectUri === args.redirectUri && grant.tokenEndpoint === args.tokenEndpoint
    return matches && !secretExpired ? grant.clientInfo : undefined
  } catch {
    return undefined
  }
}

export type OAuthClientOutcome =
  | { ok: true; clientInfo: ClientInformation }
  | { ok: false; reason: string }

export const oauthClientFor = async (args: {
  row: McpServerGrantRow
  cipher: JsonCipher
  nowMs: number
  publicUrl: string
  redirectUri: string
  tokenEndpoint: string
  metadataDocumentSupported: boolean
  registrationEndpoint?: string | undefined
  scope?: string | undefined
  fetch: OAuthFetch
}): Promise<OAuthClientOutcome> => {
  const choice = chooseClientRegistration(args)
  if (choice.kind === EClientRegistration.MetadataDocument) {
    return { ok: true, clientInfo: { clientId: choice.clientId } }
  }
  const reusable = reusableClientOf(args)
  if (reusable !== undefined) return { ok: true, clientInfo: reusable }
  if (choice.kind === EClientRegistration.Unavailable) return { ok: false, reason: choice.reason }
  const clientInfo = await registerClient({
    registrationEndpoint: choice.registrationEndpoint,
    redirectUri: args.redirectUri,
    ...(args.scope === undefined ? {} : { scope: args.scope }),
    fetch: args.fetch,
  })
  return { ok: true, clientInfo }
}
