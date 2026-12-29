import type { SigningKey } from '../tokens/signing-key-reader'

const RIG_SIGNING_KEY: SigningKey = {
  publicKey: 'ssh-ed25519 fault-rig-unused',
  privateKey: 'fault-rig-unused',
  userName: 'Fault Rig',
  userEmail: 'fault-rig@example.com',
}

export const rigSigningKeyOf = (enabled: string | undefined) =>
  enabled === '1' ? { signingKey: { read: async () => RIG_SIGNING_KEY } } : {}
