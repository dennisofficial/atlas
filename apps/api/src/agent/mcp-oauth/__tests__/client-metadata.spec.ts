import { describe, expect, it } from 'bun:test'

import { clientMetadataDocumentOf, clientMetadataUrlOf } from '../client-metadata'

describe('the client metadata document', () => {
  it('describes the production api as a public client', () => {
    expect(clientMetadataDocumentOf('https://api.byatlas.io')).toEqual({
      client_id: 'https://api.byatlas.io/oauth/client-metadata.json',
      client_name: 'Atlas',
      client_uri: 'https://byatlas.io',
      logo_uri: 'https://api.byatlas.io/oauth/atlas-logo.png',
      redirect_uris: ['https://api.byatlas.io/mcp-oauth/callback'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      token_endpoint_auth_methods_supported: ['none'],
    })
  })

  it('follows the origin of the public api url', () => {
    const document = clientMetadataDocumentOf('https://api-pr-12.onrender.com/some/path?x=1')

    expect(document.client_id).toBe('https://api-pr-12.onrender.com/oauth/client-metadata.json')
    expect(document.redirect_uris).toEqual(['https://api-pr-12.onrender.com/mcp-oauth/callback'])
    expect(document.logo_uri).toBe('https://api-pr-12.onrender.com/oauth/atlas-logo.png')
  })

  it('names itself with the url it is served from', () => {
    const publicUrl = 'https://api.byatlas.io/'
    const url = new URL(clientMetadataUrlOf(publicUrl))

    expect(clientMetadataDocumentOf(publicUrl).client_id).toBe(url.toString())
    expect(url.protocol).toBe('https:')
    expect(url.pathname).not.toBe('/')
    expect(url.hash).toBe('')
    expect(url.search).toBe('')
  })

  it('carries no shared secret', () => {
    const document: Record<string, unknown> = clientMetadataDocumentOf('https://api.byatlas.io')

    expect(document['client_secret']).toBeUndefined()
    expect(document['client_secret_expires_at']).toBeUndefined()
  })
})
