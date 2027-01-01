import { runPageAction } from '@dltech/atlas-browser-engine'

import { pageOf } from './browser-page.js'

export const runBrowserAction = ({ webContents, ...request } = {}) =>
  runPageAction({ ...request, page: pageOf(webContents) })
