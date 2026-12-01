import { router } from 'expo-router'
import { useCallback } from 'react'

import { detailsHrefOf, type TDetailsDestination } from './details-destination'

export const useOpenDetails = (): ((destination: TDetailsDestination) => void) =>
  useCallback((destination) => {
    router.push(detailsHrefOf(destination))
  }, [])
