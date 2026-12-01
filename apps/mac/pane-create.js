import { View, WebContentsView } from 'electron'

import { ENavigation, paneNavigationOf, sameOrigin } from './links.js'
import { attachContextMenu, denyWindow, sendToBrowser } from './window-chrome.js'

export function createPaneView({ win, partition }) {
  const view = new WebContentsView({
    webPreferences: { partition, contextIsolation: true, focusOnNavigation: false },
  })
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (!sameOrigin(url, view.webContents.getURL())) return denyWindow(url)
    void view.webContents.loadURL(url)
    return { action: 'deny' }
  })
  view.webContents.on('will-navigate', (event) => {
    const plan = paneNavigationOf(event.url)
    if (plan.kind === ENavigation.Browser) sendToBrowser({ event, url: plan.url })
  })
  attachContextMenu({ win, contents: view.webContents })
  const clip = new View()
  clip.addChildView(view)
  const cover = new View()
  cover.addChildView(clip)
  win.contentView.addChildView(cover)
  cover.setVisible(false)
  return { cover, clip, view }
}
