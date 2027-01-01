import { pageUrlOf } from './browser-control-input.js'

const NO_PAGE_URL = new Set(['close', 'console', 'network', 'dialog'])

export const createTargetOf = ({ panes, tabsOf }) => {
  const missingTabOf = ({ sessionId, message }) => ({
    message: `${message}. ${tabsOf(sessionId).message}`,
  })

  return (request, input) => {
    const target = panes.targetOf({ sessionId: request.sessionId, tabId: input.tabId })
    if (target === undefined)
      return missingTabOf({ sessionId: request.sessionId, message: 'That browser tab is not open' })
    if (!target.current)
      return missingTabOf({
        sessionId: request.sessionId,
        message: 'That browser tab is no longer open',
      })
    if (NO_PAGE_URL.has(input.action)) {
      return { entry: target.entry, presented: target.presented === true }
    }
    const page = pageUrlOf(target.entry.pane.view.webContents)
    if (page === undefined || (page.protocol !== 'https:' && page.protocol !== 'http:')) {
      return { message: 'Atlas only controls http and https pages' }
    }
    return { entry: target.entry, presented: target.presented === true }
  }
}
