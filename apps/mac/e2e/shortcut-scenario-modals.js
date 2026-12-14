import { activeUrlOf, assert, clickVisible, pathOfUrl } from './shortcut-scenario-support.js'

const clickControl = async ({ probe, input, selector, bounds }) => {
  const rect = await probe.rectOf(selector)
  await clickVisible({ input, rect, bounds: bounds(), label: selector })
}

export async function proveModals({ probe, input, win }) {
  const bounds = () => win.getContentBounds()

  await clickControl({ probe, input, selector: '#fixture-sheet', bounds })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.sheet ? state : null
    },
    message: 'the fixture sheet never opened',
  })
  const sheet = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.sheetSlot && state.slot !== null ? state : null
    },
    message: 'the actual browser tab never moved inside the sheet',
  })
  assert(sheet.slot.y > 40, `the sheet slot sat at y ${sheet.slot.y}`)

  const page = probe.pageOfPath(pathOfUrl(activeUrlOf(sheet)))
  assert(page !== undefined, 'the sheet browser has no native page')
  const field = await probe.pointAtPage({ contents: page, selector: '#field', bounds, input })
  await input.click(field)
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).focused,
    message: 'the page inside the sheet never took focus',
  })

  const tabs = (await probe.host()).model.tabs.length
  await input.chord({ key: 't' })
  await probe.waitFor({
    read: async () => (await probe.host()).model.tabs.length === tabs + 1,
    message: 'CmdT failed inside a containing sheet',
  })
  await input.chord({ key: 'w' })
  await probe.waitFor({
    read: async () => (await probe.host()).model.tabs.length === tabs,
    message: 'CmdW failed inside a containing sheet',
  })

  await clickControl({ probe, input, selector: '#fixture-dialog-open', bounds })
  await probe.waitFor({
    read: async () => (await probe.host()).dialog,
    message: 'the fixture dialog never opened',
  })
  const protectedTabs = (await probe.host()).model.tabs.length
  await input.chord({ key: 'w' })
  await new Promise((resolve) => setTimeout(resolve, 400))
  const guarded = await probe.host()
  assert(guarded.dialog, 'the fixture dialog closed on its own')
  assert(guarded.model.tabs.length === protectedTabs, 'CmdW closed a tab underneath an open dialog')
  assert(win.isVisible() === true, 'CmdW underneath the dialog hid the window')

  await clickControl({ probe, input, selector: '#fixture-dismiss-dialog', bounds })
  await probe.waitFor({
    read: async () => (await probe.host()).dialog === false,
    message: 'the dialog never closed',
  })

  await input.chord({ key: 'q' })
  const quit = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.quit && state.sheet ? state : null
    },
    message: 'CmdQ did not compose the quit prompt over the containing sheet',
  })
  assert(
    quit.quitTitle === 'Are you sure you want to close Atlas?',
    `quit title over the sheet was ${quit.quitTitle}`,
  )
  assert(quit.quitCount === 1, `quit opened ${quit.quitCount} prompts over the sheet`)
  await input.press('Escape')
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return !state.quit && state.sheet ? state : null
    },
    message: 'Escape did not dismiss the quit prompt over the sheet',
  })
  assert(win.isDestroyed() !== true, 'refusing quit over the sheet destroyed the window')
  assert(win.isVisible() === true, 'refusing quit over the sheet hid the window')

  await clickControl({ probe, input, selector: '#fixture-close-sheet', bounds })
  await probe.waitFor({
    read: async () => (await probe.host()).sheet === false,
    message: 'the sheet never closed',
  })

  return { sheet: true, dialog: guarded.model.tabs.length, quitOverSheet: quit.quitTitle }
}
