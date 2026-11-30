import { describe, expect, it } from 'bun:test'

import {
  chooseClientRegistration,
  EClientRegistration,
  NO_CLIENT_REGISTRATION_REASON,
} from '../client-choice'

const PROD = 'https://api.byatlas.io'
const REGISTER = 'https://auth.example.com/register'

describe('chooseClientRegistration', () => {
  it('uses the metadata document when the server supports it, even beside registration', () => {
    expect(
      chooseClientRegistration({
        publicUrl: PROD,
        metadataDocumentSupported: true,
        registrationEndpoint: REGISTER,
      }),
    ).toEqual({
      kind: EClientRegistration.MetadataDocument,
      clientId: 'https://api.byatlas.io/oauth/client-metadata.json',
    })
  })

  it('falls back to dynamic registration when the server does not support the document', () => {
    expect(
      chooseClientRegistration({
        publicUrl: PROD,
        metadataDocumentSupported: false,
        registrationEndpoint: REGISTER,
      }),
    ).toEqual({ kind: EClientRegistration.Dynamic, registrationEndpoint: REGISTER })
  })

  it('falls back to dynamic registration when the api origin cannot serve a public document', () => {
    for (const publicUrl of ['http://localhost:3000', 'https://127.0.0.1:8443', 'http://api.dev']) {
      expect(
        chooseClientRegistration({
          publicUrl,
          metadataDocumentSupported: true,
          registrationEndpoint: REGISTER,
        }),
      ).toEqual({ kind: EClientRegistration.Dynamic, registrationEndpoint: REGISTER })
    }
  })

  it('refuses with a reason when neither approach is available', () => {
    expect(chooseClientRegistration({ publicUrl: PROD, metadataDocumentSupported: false })).toEqual(
      { kind: EClientRegistration.Unavailable, reason: NO_CLIENT_REGISTRATION_REASON },
    )
    expect(
      chooseClientRegistration({
        publicUrl: 'http://localhost:3000',
        metadataDocumentSupported: true,
      }),
    ).toEqual({ kind: EClientRegistration.Unavailable, reason: NO_CLIENT_REGISTRATION_REASON })
  })
})
