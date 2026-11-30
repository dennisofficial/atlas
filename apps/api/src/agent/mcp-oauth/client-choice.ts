import { clientMetadataUrlOf, servesPublicMetadataDocument } from './client-metadata'

export enum EClientRegistration {
  MetadataDocument = 'metadata_document',
  Dynamic = 'dynamic',
  Unavailable = 'unavailable',
}

export type ClientRegistrationChoice =
  | { kind: EClientRegistration.MetadataDocument; clientId: string }
  | { kind: EClientRegistration.Dynamic; registrationEndpoint: string }
  | { kind: EClientRegistration.Unavailable; reason: string }

export const NO_CLIENT_REGISTRATION_REASON =
  'the server accepts neither a client metadata document nor dynamic client registration'

export const chooseClientRegistration = (args: {
  publicUrl: string
  metadataDocumentSupported: boolean
  registrationEndpoint?: string | undefined
}): ClientRegistrationChoice => {
  if (args.metadataDocumentSupported && servesPublicMetadataDocument(args.publicUrl)) {
    return {
      kind: EClientRegistration.MetadataDocument,
      clientId: clientMetadataUrlOf(args.publicUrl),
    }
  }
  if (args.registrationEndpoint !== undefined) {
    return { kind: EClientRegistration.Dynamic, registrationEndpoint: args.registrationEndpoint }
  }
  return { kind: EClientRegistration.Unavailable, reason: NO_CLIENT_REGISTRATION_REASON }
}
