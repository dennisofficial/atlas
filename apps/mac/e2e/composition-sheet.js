import { sleep } from './os-driver.js'
import { setBrowserBand } from './composition-browser.js'

export async function proveBrowserSheet(args) {
  const { browser, win, layers, os, input, box, browserState, changeModal, points } = args
  await win.webContents.executeJavaScript('window.fixtureSetSheet(true)')
  await sleep(500)
  const alone = {
    overlay: layers.hasOverlay(),
    green: (await os.shot({ box: box(), name: '06-browser-in-sheet' })).green(points.browser),
  }
  await input.click(points.browserField)
  await input.type('s')
  alone.browser = await browserState()
  await changeModal(true)
  await sleep(150)
  await setBrowserBand({ browser, band: 190 })
  const first = await os.shot({ box: box(), name: '07-dialog-over-sheet-browser' })
  await setBrowserBand({ browser, band: 230 })
  const second = await os.shot({ box: box() })
  const modal = {
    overlay: layers.hasOverlay(),
    green: first.green(points.browser),
    card: first.green(points.overCard),
    animation: Math.abs(second.green(points.browser) - first.green(points.browser)),
  }
  await changeModal(false)
  await sleep(150)
  const closed = {
    overlay: layers.hasOverlay(),
    green: (await os.shot({ box: box(), name: '08-sheet-browser-restored' })).green(points.browser),
  }
  await win.webContents.executeJavaScript('window.fixtureSetSheet(false)')
  await sleep(200)
  return { alone, modal, closed }
}
