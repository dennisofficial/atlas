import { valueOf } from './browser-action-support.js'

const refOf = (message, pattern) => new RegExp(pattern).exec(message)?.[1]

export const runLargePageChecks = async ({ webContents, runCall, base }) => {
  const nav = await runCall({ action: 'navigate', url: `${base}/large` })
  const snapshotStart = Date.now()
  const snapshot = await runCall({ action: 'snapshot' })
  const snapshotMs = Date.now() - snapshotStart
  const ref = refOf(snapshot.message, 'button "Open 1" @(e\\d+)')
  const clickStart = Date.now()
  const click = await runCall({ action: 'click', ref })
  const clickMs = Date.now() - clickStart
  return {
    navigateOk: nav.ok,
    snapshotOk: snapshot.ok,
    snapshotMs,
    snapshotLines: snapshot.message.split('\n').length,
    ref,
    clickOk: click.ok,
    clickMs,
    opened: await valueOf(webContents, 'window.opened'),
  }
}
