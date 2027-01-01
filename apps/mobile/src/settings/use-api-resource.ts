import { useCallback, useEffect, useReducer, useState } from 'react'

import {
  type TResourceAction,
  apiResourceReducer,
  EResourceAction,
  EResourceState,
  initialApiResourceState,
} from './api-resource-state'

export const useApiResource = <T>({
  load,
  deps,
}: {
  load: () => Promise<T>
  deps: readonly unknown[]
}): { state: EResourceState; data: T | null; settled: number; reload: () => void } => {
  const [state, dispatch] = useReducer(apiResourceReducer<T>, undefined, initialApiResourceState<T>)
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState(0)

  useEffect(() => {
    let cancelled = false
    const settle = (action: TResourceAction<T>) => {
      if (cancelled) return
      dispatch(action)
      setSettled((current) => current + 1)
    }
    dispatch({ type: EResourceAction.Started })
    load().then(
      (data) => settle({ type: EResourceAction.Loaded, data }),
      () => settle({ type: EResourceAction.Failed }),
    )
    return () => {
      cancelled = true
    }
  }, [...deps, attempt])

  const reload = useCallback(() => setAttempt((current) => current + 1), [])

  return { state: state.state, data: state.data, settled, reload }
}
