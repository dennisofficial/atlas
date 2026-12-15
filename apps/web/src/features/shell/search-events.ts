import { useEffect } from 'react'

const OPEN_SEARCH_EVENT = 'atlas:open-search'

export const requestOpenSearch = (options?: { archived: boolean }): void => {
  window.dispatchEvent(new CustomEvent(OPEN_SEARCH_EVENT, { detail: options?.archived === true }))
}

export function useOpenSearchRequests(onOpen: (archived: boolean) => void) {
  useEffect(() => {
    const handleOpen = (event: Event) =>
      onOpen(event instanceof CustomEvent && event.detail === true)
    window.addEventListener(OPEN_SEARCH_EVENT, handleOpen)
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, handleOpen)
  }, [onOpen])
}
