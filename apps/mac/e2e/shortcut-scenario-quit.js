import { activeUrlOf, assert, clickVisible, pathOfUrl } from './shortcut-scenario-support.js'
import { sleep } from './os-driver.js'

const openQuitPrompt = async ({ probe, input, label }) => {
  await input.chord({ key: 'q' })
  return probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.quit ? state : null
    },
    message: `${label}: the React quit prompt never opened`,
  })
}

const waitClosed = ({ probe, label }) =>
  probe.waitFor({
    read: async () => {
      const held = await probe.host()
      return !held.quit ? held : null
    },
    message: label,
  })

const paintBand = async ({ page, band }) => {
  const painted = await page.executeJavaScript(`(async () => {
    window.fixtureColorBand = ${band}
    window.paintFixtureFrame()
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return { band: window.fixtureColorBand, ticks: window.ticks }
  })()`)
  assert(painted.band === band, `the painted color band was ${painted.band}, expected ${band}`)
  return painted
}

const samplePointOf = ({ slot, card, bounds }) => {
  assert(slot !== null, 'the live page slot vanished under the quit prompt')
  assert(card !== null, 'the quit card is not measurable')
  const left = Math.max(slot.x, 0)
  const top = Math.max(slot.y, 0)
  const right = Math.min(slot.x + slot.width, bounds.width)
  const bottom = Math.min(slot.y + slot.height, bounds.height)
  assert(
    right - left >= 60 && bottom - top >= 60,
    `the visible page region is too small ${JSON.stringify({ slot, bounds })}`,
  )
  const insideCard = (x, y) =>
    x >= card.x && x <= card.x + card.width && y >= card.y && y <= card.y + card.height
  const fractions = [
    [0.15, 0.5],
    [0.85, 0.5],
    [0.5, 0.12],
    [0.5, 0.88],
    [0.2, 0.85],
    [0.8, 0.15],
    [0.5, 0.5],
  ]
  for (const [fx, fy] of fractions) {
    const x = left + (right - left) * fx
    const y = top + (bottom - top) * fy
    if (!insideCard(x, y)) return { x, y }
  }
  throw new Error(`no visible page point outside the quit card ${JSON.stringify(card)}`)
}

export async function proveQuit({ probe, input, os, box, win, result, cleanup, commands }) {
  const state = await probe.host()
  assert(state.model.tabs.length > 0, 'quit needs an open tab')
  const page = probe.pageOfPath(pathOfUrl(activeUrlOf(state)))
  assert(page !== undefined, 'quit needs a live native page')
  const pageId = page.id
  const pageIds = probe.pages().map((contents) => contents.id)

  const fieldPoint = await probe.pointAtPage({
    contents: page,
    selector: '#field',
    bounds: box,
    input,
  })
  await input.click(fieldPoint)
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).focused,
    message: 'the quit page never took focus',
  })
  await input.chord({ key: 'a' })
  await input.type('keep')
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).field === 'keep',
    message: 'the native field never held keep before CmdQ',
  })

  const first = await openQuitPrompt({ probe, input, label: 'first CmdQ' })
  assert(
    first.quitTitle === 'Are you sure you want to close Atlas?',
    `quit title was ${first.quitTitle}`,
  )
  assert(
    first.quitButtons.join(',') === 'No,Yes',
    `quit buttons were ${first.quitButtons.join(',')}`,
  )
  assert(first.quitCount === 1, `quit opened ${first.quitCount} prompts`)
  assert(first.activeText === 'No', `initial quit focus was ${first.activeText}`)

  await input.chord({ key: 'q' })
  await sleep(300)
  const repeated = await probe.host()
  assert(repeated.quitCount === 1, 'a repeated CmdQ opened a second prompt')

  await input.press('Escape')
  const escaped = await waitClosed({ probe, label: 'Escape did not dismiss the quit prompt' })
  const fieldAfterEscape = (await probe.pageState(page)).field
  assert(cleanup() === 0, 'a refused quit ran cleanup')
  assert(win.isDestroyed() !== true, 'a refused quit destroyed the window')
  assert(win.isVisible() === true, 'Escape hid the window')
  assert(fieldAfterEscape === 'keep', `Escape changed the native field to ${fieldAfterEscape}`)
  assert(
    probe.pages().some((contents) => contents.id === pageId),
    'a refused quit released the live page',
  )
  const ticksA = (await probe.pageState(page)).ticks
  await sleep(120)
  const ticksB = (await probe.pageState(page)).ticks
  assert(ticksB > ticksA, 'the page stopped painting while the quit prompt was up')

  const tabsBefore = escaped.model.tabs.length
  await openQuitPrompt({ probe, input, label: 'quit before CmdW' })
  await input.chord({ key: 'w' })
  const afterW = await waitClosed({ probe, label: 'CmdW did not answer No to the quit prompt' })
  assert(afterW.model.tabs.length === tabsBefore, 'CmdW while quit was open closed a tab')
  assert(cleanup() === 0, 'CmdW while quit was open ran cleanup')
  assert(win.isVisible() === true, 'CmdW while quit was open hid the window')

  await openQuitPrompt({ probe, input, label: 'quit before No' })
  const no = await probe.rectOfText({
    selector: '[data-slot="alert-dialog-footer"] button',
    text: 'No',
  })
  await clickVisible({ input, rect: no, bounds: box(), label: 'the No button' })
  const refused = await waitClosed({ probe, label: 'No did not dismiss the quit prompt' })
  const fieldAfterNo = (await probe.pageState(page)).field
  assert(cleanup() === 0, 'No ran cleanup')
  assert(
    probe.pages().some((contents) => contents.id === pageId),
    'No released the live page',
  )
  assert(win.isDestroyed() !== true, 'No destroyed the window')
  assert(win.isVisible() === true, 'No hid the window')
  assert(fieldAfterNo === 'keep', `No changed the native field to ${fieldAfterNo}`)
  assert(refused.model.tabs.length === tabsBefore, 'No closed a browser tab')

  const final = await openQuitPrompt({ probe, input, label: 'final CmdQ' })
  const yes = await probe.rectOfText({
    selector: '[data-slot="alert-dialog-footer"] button',
    text: 'Yes',
  })
  const finalNo = await probe.rectOfText({
    selector: '[data-slot="alert-dialog-footer"] button',
    text: 'No',
  })
  const card = await probe.rectOf('[data-slot="alert-dialog-content"]')
  assert(yes !== null && finalNo !== null, 'the final quit prompt is missing a button')

  const bounds = box()
  const point = samplePointOf({ slot: final.slot, card, bounds })
  const opened = await paintBand({ page, band: 170 })
  const firstShot = await os.shot({ box: bounds, name: 'quit-before-yes' })
  const firstRgb = firstShot.rgb(point)
  const second = await paintBand({ page, band: 230 })
  const secondShot = await os.shot({ box: bounds, name: 'quit-band-230' })
  const secondRgb = secondShot.rgb(point)
  await sleep(120)
  const ticksAfter = (await probe.pageState(page)).ticks

  assert(win.isVisible() === true, 'the window is not visible under the final quit prompt')
  assert(
    firstRgb.g > firstRgb.r + 40 && firstRgb.g > firstRgb.b + 40,
    `the first live page sample was not green ${JSON.stringify(firstRgb)} at ${JSON.stringify(point)}`,
  )
  assert(
    secondRgb.g > secondRgb.r + 40 && secondRgb.g > secondRgb.b + 40,
    `the second live page sample was not green ${JSON.stringify(secondRgb)} at ${JSON.stringify(point)}`,
  )
  assert(firstRgb.g >= 40 && firstRgb.g <= 190, `the first dimmed page green was ${firstRgb.g}`)
  assert(secondRgb.g >= 40 && secondRgb.g <= 190, `the second dimmed page green was ${secondRgb.g}`)
  const greenDelta = secondRgb.g - firstRgb.g
  assert(
    Math.abs(greenDelta) >= 8,
    `the live page green changed by ${greenDelta} between the two bands`,
  )

  result.quit = {
    title: final.quitTitle,
    buttons: final.quitButtons,
    no: finalNo,
    yes,
    card,
    point,
    rgb: { first: firstRgb, second: secondRgb },
    greenDelta,
    dimmedGreen: firstRgb.g,
    ticks: [opened.ticks, second.ticks, ticksAfter],
    field: { before: 'keep', afterEscape: fieldAfterEscape, afterNo: fieldAfterNo },
    pageId,
    pageIds,
    cleanupBefore: cleanup(),
    commands: commands.length,
  }
  assert(cleanup() === 0, 'a refused quit ran cleanup before Yes')
  await clickVisible({ input, rect: yes, bounds, label: 'the Yes button' })
}
