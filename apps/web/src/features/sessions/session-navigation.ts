const SESSION_NAVIGATION = 'atlas:session-navigation'

export function notifySessionNavigation(url: string): void {
  const target = new URL(url, window.location.href)
  window.dispatchEvent(new CustomEvent(SESSION_NAVIGATION, { detail: target.pathname }))
}

export function watchSessionNavigation(handleSwitch: (switching: boolean) => void): () => void {
  const current = window.location.pathname
  function handleNavigation(event: Event) {
    if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return
    handleSwitch(event.detail.startsWith('/sessions/') && event.detail !== current)
  }
  window.addEventListener(SESSION_NAVIGATION, handleNavigation)
  return () => window.removeEventListener(SESSION_NAVIGATION, handleNavigation)
}
