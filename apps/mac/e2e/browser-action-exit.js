import { runBrowserAction } from '../browser-action.js'
import { sleep, valueOf } from './browser-action-support.js'

export const runExitChecks = async ({ webContents, runOne }) => {
  const abortController = new AbortController()
  abortController.abort()
  const before = await valueOf(webContents, 'window.clicks')
  const abortedBefore = await runOne(
    { action: 'click', x: 10, y: 10 },
    { signal: abortController.signal },
  )
  const midController = new AbortController()
  const abortedDuring = await runOne(
    { action: 'click', x: 10, y: 10 },
    {
      signal: midController.signal,
      onPointer: (event) => {
        if (event.phase === 'move') midController.abort()
      },
    },
  )
  await sleep(120)
  const abort = { before, after: await valueOf(webContents, 'window.clicks') }
  const destroyed = await runBrowserAction({
    webContents: { isDestroyed: () => true },
    input: { action: 'snapshot' },
  })
  return { abortedBefore, abortedDuring, abort, destroyed }
}
