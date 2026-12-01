import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react'

export type TDetailsPage = { title: string; render: () => ReactNode }

export type TDetailsNavigation = {
  push: (page: TDetailsPage) => void
  back: () => void
}

export enum EDetailsDirection {
  None = 'none',
  Forward = 'forward',
  Back = 'back',
}

const DetailsNavigationContext = createContext<TDetailsNavigation | null>(null)

export const useDetailsNavigation = (): TDetailsNavigation => {
  const navigation = useContext(DetailsNavigationContext)
  if (navigation === null) {
    throw new Error('useDetailsNavigation needs a DetailsNavigationProvider above it')
  }
  return navigation
}

export const DetailsNavigationProvider = ({
  children,
}: {
  children: (state: {
    page: TDetailsPage | undefined
    depth: number
    direction: EDetailsDirection
  }) => ReactNode
}) => {
  const [pages, setPages] = useState<readonly TDetailsPage[]>([])
  const [direction, setDirection] = useState(EDetailsDirection.None)
  const push = useCallback((page: TDetailsPage) => {
    setDirection(EDetailsDirection.Forward)
    setPages((held) => [...held, page])
  }, [])
  const back = useCallback(() => {
    setDirection(EDetailsDirection.Back)
    setPages((held) => held.slice(0, -1))
  }, [])
  const navigation = useMemo(() => ({ push, back }), [push, back])
  return (
    <DetailsNavigationContext.Provider value={navigation}>
      {children({ page: pages.at(-1), depth: pages.length, direction })}
    </DetailsNavigationContext.Provider>
  )
}
