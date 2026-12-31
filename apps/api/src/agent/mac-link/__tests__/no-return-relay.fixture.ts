import type { MacLinkRelay } from '../relay'

export const noReturnRelay: Pick<MacLinkRelay, 'seenRecently' | 'announce' | 'onReturn'> = {
  seenRecently: async () => false,
  announce: async () => undefined,
  onReturn: async () => async () => undefined,
}
