import { sessionIdOfPane } from './pane-command.js'

const PAGE_PROTOCOLS = new Set(['http:', 'https:', 'about:', 'blob:', 'data:', 'file:', 'chrome:'])

export function openableUrl(url) {
  try {
    return PAGE_PROTOCOLS.has(new URL(url).protocol)
  } catch {
    return false
  }
}

export function windowOpenHandlerOf({
  entry,
  createPopup,
  adopt,
  emit,
  publish,
  isCurrent = () => true,
}) {
  return (details) => {
    if (!openableUrl(details.url) || createPopup === undefined) {
      console.error(`[pane] refused to open ${details.url}`)
      return { action: 'deny' }
    }
    const id = `pane:${sessionIdOfPane(entry.id) ?? entry.id}:tab-${crypto.randomUUID()}`
    const openerId = entry.id
    const profileId = entry.profileId
    return {
      action: 'allow',
      createWindow: (options) => {
        if (!isCurrent()) return undefined
        const pane = createPopup({ id, openerId, options: options ?? details, profileId })
        if (pane === undefined) return undefined
        const adopted = adopt({ id, openerId, pane, profileId })
        adopted.requested = details.url
        emit({ kind: 'popup', id, openerId, url: details.url })
        publish(adopted)
        return pane.view.webContents
      },
    }
  }
}
