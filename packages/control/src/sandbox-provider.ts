import { DEFAULT_SANDBOX_PROVIDER, ESandboxProvider } from '@dltech/atlas-protocol'

export const sandboxProviderOfStored = (stored: string): ESandboxProvider =>
  Object.values(ESandboxProvider).find((provider) => provider === stored) ??
  DEFAULT_SANDBOX_PROVIDER
