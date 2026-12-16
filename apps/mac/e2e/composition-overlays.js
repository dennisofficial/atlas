import { sleep } from './os-driver.js'
import { setBrowserBand } from './composition-browser.js'

const BROWSER_FIELD = { x: 720, y: 178 }
const BROWSER_PAGE = { x: 620, y: 520 }
const PORTAL_CENTER = { x: 760, y: 360 }
const TOOLTIP_CENTER = { x: 760, y: 480 }
const STEADY_BAND = 200

const isGreen = ({ r, g, b }) => g > 150 && r < 90 && b < 90
const isRed = ({ r, g, b }) => r > 150 && g < 110 && b < 110
const isBlue = ({ r, g, b }) => b > 150 && r < 120
const isYellow = ({ r, g, b }) => r > 190 && g > 140 && b < 120

const centerOf = (rect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })

async function rectOf({ contents, selector }) {
  return contents.executeJavaScript(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (el === null) return null
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  })()`)
}

function toastSample(rect) {
  return { x: Math.round(rect.x + 6), y: Math.round(rect.y + rect.height / 2) }
}

export async function proveBrowserOverlays(args) {
  const { browser, win, layers, os, input, box, browserState } = args
  const run = (code) => win.webContents.executeJavaScript(code)
  const shot = (name) => os.shot({ box: box(), name })

  await browser.executeJavaScript("document.getElementById('field').value = ''")
  await setBrowserBand({ browser, band: STEADY_BAND })
  await sleep(200)

  await input.click(BROWSER_FIELD)
  await input.type('ab')
  const typingBefore = (await browserState()).field

  await run('window.fixtureToastOn()')
  await sleep(600)
  const toastRect = await rectOf({ contents: win.webContents, selector: '#fixture-toast' })
  const toastFrame = await shot('09-toast')
  const toastPixels = toastRect === null ? null : toastFrame.rgb(toastSample(toastRect))
  const toastBrowser = toastFrame.rgb(BROWSER_PAGE)
  const toastRaised = layers.hasOverlay()
  const toastFocused = browser.isFocused()

  await input.type('cd')
  const typingAfter = (await browserState()).field

  const pageBefore = (await browserState()).clicks
  await input.click(BROWSER_PAGE)
  const pageAfter = (await browserState()).clicks
  const scrollBefore = (await browserState()).scrollY
  await input.scrollDown()
  const scrollAfter = (await browserState()).scrollY

  const actionRect = await rectOf({ contents: win.webContents, selector: '#fixture-toast-action' })
  const toastClicksBefore = await run('window.fixtureToastClicks ?? null')
  if (actionRect !== null) await input.click(centerOf(actionRect))
  const toastClicksAfter = await run('window.fixtureToastClicks ?? null')
  const pageAfterToastClick = (await browserState()).clicks

  await run('window.fixtureToastOff()')
  await sleep(500)
  const released = layers.hasOverlay() === false

  await run('window.fixturePortalOn()')
  await sleep(400)
  const portalRaised = layers.hasOverlay()
  const portalFrame = await shot('10-portal')
  const portalPixels = portalFrame.rgb(PORTAL_CENTER)
  const portalBrowser = portalFrame.rgb(BROWSER_PAGE)
  await run('window.fixturePortalOff()')
  await sleep(300)

  await run('window.fixtureTooltipOn()')
  await sleep(400)
  const tooltipRaised = layers.hasOverlay()
  const tooltipPixels = (await shot('11-tooltip')).rgb(TOOLTIP_CENTER)
  const passBefore = (await browserState()).clicks
  await input.click(TOOLTIP_CENTER)
  const passAfter = (await browserState()).clicks
  await run('window.fixtureTooltipOff()')
  await sleep(300)

  const finalBefore = (await browserState()).clicks
  await input.click(BROWSER_PAGE)
  const finalAfter = (await browserState()).clicks

  return {
    toast: {
      rect: toastRect,
      pixels: toastPixels,
      browserPixels: toastBrowser,
      raised: toastRaised,
      browserFocused: toastFocused,
      typingBefore,
      typingAfter,
      pageBefore,
      pageAfter,
      scrollBefore,
      scrollAfter,
      toastClicksBefore,
      toastClicksAfter,
      pageAfterToastClick,
      green: isGreen(toastBrowser),
      red: toastPixels !== null && isRed(toastPixels),
    },
    release: { released },
    portal: {
      raised: portalRaised,
      pixels: portalPixels,
      browserPixels: portalBrowser,
      blue: isBlue(portalPixels),
      green: isGreen(portalBrowser),
    },
    tooltip: {
      raised: tooltipRaised,
      pixels: tooltipPixels,
      yellow: isYellow(tooltipPixels),
      passBefore,
      passAfter,
    },
    final: { before: finalBefore, after: finalAfter },
  }
}
