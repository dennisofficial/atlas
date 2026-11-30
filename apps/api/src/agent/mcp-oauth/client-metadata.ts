import { MCP_OAUTH_CALLBACK_PATH } from './callback-path'

export const CLIENT_METADATA_PATH = '/oauth/client-metadata.json'
export const CLIENT_LOGO_PATH = '/oauth/atlas-logo.png'
export const ATLAS_CLIENT_NAME = 'Atlas'
export const ATLAS_CLIENT_URI = 'https://byatlas.io'
export const ATLAS_GRANT_TYPES = ['authorization_code', 'refresh_token']
export const ATLAS_RESPONSE_TYPES = ['code']
export const ATLAS_TOKEN_AUTH_METHOD = 'none'

export type ClientMetadataDocument = {
  client_id: string
  client_name: string
  client_uri: string
  logo_uri: string
  redirect_uris: string[]
  grant_types: string[]
  response_types: string[]
  token_endpoint_auth_method: string
  token_endpoint_auth_methods_supported: string[]
}

const originOf = (publicUrl: string): string => new URL(publicUrl).origin

export const mcpRedirectUriOf = (publicUrl: string): string =>
  `${originOf(publicUrl)}${MCP_OAUTH_CALLBACK_PATH}`

export const clientMetadataUrlOf = (publicUrl: string): string =>
  `${originOf(publicUrl)}${CLIENT_METADATA_PATH}`

export const clientMetadataDocumentOf = (publicUrl: string): ClientMetadataDocument => ({
  client_id: clientMetadataUrlOf(publicUrl),
  client_name: ATLAS_CLIENT_NAME,
  client_uri: ATLAS_CLIENT_URI,
  logo_uri: `${originOf(publicUrl)}${CLIENT_LOGO_PATH}`,
  redirect_uris: [mcpRedirectUriOf(publicUrl)],
  grant_types: ATLAS_GRANT_TYPES,
  response_types: ATLAS_RESPONSE_TYPES,
  token_endpoint_auth_method: ATLAS_TOKEN_AUTH_METHOD,
  token_endpoint_auth_methods_supported: [ATLAS_TOKEN_AUTH_METHOD],
})

const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]']

export const servesPublicMetadataDocument = (publicUrl: string): boolean => {
  const url = new URL(publicUrl)
  return url.protocol === 'https:' && !LOOPBACK_HOSTS.includes(url.hostname)
}
