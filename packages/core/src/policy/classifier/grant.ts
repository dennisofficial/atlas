import type { ERiskDimension } from './dimension'

export enum EGrantScope {
  Thread = 'thread',
}

export type GrantOffer = { subject: string; dimensions: readonly ERiskDimension[] }
