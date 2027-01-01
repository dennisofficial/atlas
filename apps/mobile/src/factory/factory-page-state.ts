import { EResourceState } from '../settings/api-resource-state'

export type TFactoryLoaded<T> = { supported: true; data: T } | { supported: false }

export enum EFactoryPage {
  Loading = 'loading',
  Failed = 'failed',
  Unsupported = 'unsupported',
  Ready = 'ready',
}

export const factoryPageOf = <T>({
  loaded,
  state,
}: {
  loaded: TFactoryLoaded<T> | null
  state: EResourceState
}): EFactoryPage => {
  if (loaded !== null) return loaded.supported ? EFactoryPage.Ready : EFactoryPage.Unsupported
  return state === EResourceState.Failed ? EFactoryPage.Failed : EFactoryPage.Loading
}
