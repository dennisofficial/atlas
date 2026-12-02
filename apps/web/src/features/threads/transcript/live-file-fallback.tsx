'use client'

import { createContext, useContext, type ReactNode } from 'react'

const LiveFileFallbackContext = createContext(true)

export function LiveFileFallbackProvider({
  allow,
  children,
}: {
  allow: boolean
  children: ReactNode
}) {
  return (
    <LiveFileFallbackContext.Provider value={allow}>{children}</LiveFileFallbackContext.Provider>
  )
}

export const useLiveFileFallback = (): boolean => useContext(LiveFileFallbackContext)
