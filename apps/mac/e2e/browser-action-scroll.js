import { refOf, sleep, valueOf } from './browser-action-support.js'

export const runScrollDuringClick = async ({ webContents, runOne }) => {
  await valueOf(webContents, 'window.scrollTo(0, 0)')
  await sleep(120)
  const snapshot = await runOne({ action: 'snapshot' })
  const increment = refOf(snapshot.message, 'button "Increment" @(e\\d+)')
  const before = await valueOf(webContents, 'window.clicks')
  let scrolled = false
  const clicked = await runOne(
    { action: 'click', ref: increment },
    {
      onPointer: (event) => {
        if (event.phase !== 'move' || scrolled) return
        scrolled = true
        void valueOf(webContents, 'window.scrollBy(0, 70)')
      },
    },
  )
  await sleep(120)
  const result = {
    ok: clicked.ok,
    message: clicked.message,
    before,
    after: await valueOf(webContents, 'window.clicks'),
    scrollY: await valueOf(webContents, 'Math.round(window.scrollY)'),
  }
  await valueOf(webContents, 'window.scrollTo(0, 0)')
  return result
}
