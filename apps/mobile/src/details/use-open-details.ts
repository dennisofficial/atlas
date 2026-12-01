import { router } from 'expo-router'
import { createElement, useCallback } from 'react'

import { DetailsDestinationBody } from './details-destination-body'
import { detailsHrefOf, type TDetailsDestination } from './details-destination'
import { EDetailsNavigation } from './details-mode'
import { useDetailsNavigation } from './details-navigation'
import { useDetailsNavigationMode } from './use-details-mode'

export const useOpenDetails = (): ((destination: TDetailsDestination) => void) => {
  const navigation = useDetailsNavigation()
  const mode = useDetailsNavigationMode()
  return useCallback(
    (destination) => {
      if (mode === EDetailsNavigation.Native) {
        router.push(detailsHrefOf(destination))
        return
      }
      navigation.push({
        title: destination.title,
        render: () => createElement(DetailsDestinationBody, { destination }),
      })
    },
    [navigation, mode],
  )
}
