import { useCallback, useState } from 'react'

import type { IModelSelection } from '../../composer/model-options'

export type OptimisticModelPick = {
  chosen: IModelSelection | undefined
  onSelect: (selection: IModelSelection) => Promise<boolean>
  drop: () => void
}

export const useOptimisticModelPick = (args: {
  send: ((selection: IModelSelection) => Promise<unknown>) | undefined
  onSent?: (() => void) | undefined
  onFailed?: (() => void) | undefined
}): OptimisticModelPick => {
  const [chosen, setChosen] = useState<IModelSelection | undefined>(undefined)

  const handleSelect = async (selection: IModelSelection): Promise<boolean> => {
    setChosen(selection)
    args.onSent?.()
    if (args.send === undefined) return false
    try {
      await args.send(selection)
      return true
    } catch {
      setChosen((current) => (current === selection ? undefined : current))
      args.onFailed?.()
      return false
    }
  }

  const drop = useCallback(() => setChosen(undefined), [])

  return { chosen, onSelect: handleSelect, drop }
}
