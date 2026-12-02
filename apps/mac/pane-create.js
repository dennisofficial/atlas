import { View, WebContentsView } from 'electron'

import { ENavigation, paneNavigationOf } from './links.js'
import { attachContextMenu, sendToBrowser } from './window-chrome.js'

export function createPaneView({ win, partition, webPreferences, webContents }) {
  const view = new WebContentsView({
    ...(webContents === undefined ? {} : { webContents }),
    webPreferences: {
      ...webPreferences,
      partition,
      contextIsolation: true,
      focusOnNavigation: false,
    },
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
  cover.setVisible(false)
  return { cover, clip, view }
}
