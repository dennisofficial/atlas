import { EResourceState } from '../../settings/api-resource-state'

export enum EDecisionsView {
  Loading = 'loading',
  Failed = 'failed',
  Empty = 'empty',
  List = 'list',
}

export const decisionsViewOf = ({
  count,
  state,
  failed,
}: {
  count: number | null
  state: EResourceState
  failed: boolean
}): EDecisionsView => {
  if (count === null) {
    return state === EResourceState.Failed ? EDecisionsView.Failed : EDecisionsView.Loading
  }
  if (count > 0) return EDecisionsView.List
  return failed ? EDecisionsView.Failed : EDecisionsView.Empty
}
