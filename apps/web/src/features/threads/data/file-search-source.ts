import { RemoteRequestFailed } from '@dltech/atlas-client/channel'

export const isSearchUnsupported = (failure: unknown): boolean =>
  failure instanceof RemoteRequestFailed &&
  JSON.stringify(failure.data).includes('unknown request op')
