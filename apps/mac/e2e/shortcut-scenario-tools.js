import {
  activePaneOf,
  activeUrlOf,
  assert,
  clickVisible,
  pathOfUrl,
} from './shortcut-scenario-support.js'

const focusPage = async ({ probe, input, path, bounds }) => {
  const page = probe.pageOfPath(path)
  assert(page !== undefined, `no native page exists for ${path}`)
  const field = await probe.pointAtPage({ contents: page, selector: '#field', bounds, input })
  await input.click(field)
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).focused,
    message: `the ${path} page never took focus`,
  })
  return page
}

const navigate = async ({ probe, input, origin, path, native = () => ({}), bounds }) => {
  const before = await probe.host()
  if (before.active !== 'Address') {
    if (before.slot === null) {
      const address = await probe.rectOf('input[aria-label="Address"]')
      await clickVisible({ input, rect: address, bounds: bounds(), label: 'the address input' })
    } else {
      await input.chord({ key: 'l' })
    }
  }
  let last
  try {
    await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        last = state
        return state.active === 'Address' ? state : null
      },
      message: 'address never focused',
    })
  } catch (error) {
    throw new Error(
      `${error.message}\nhost: ${JSON.stringify(last)}\nnative: ${JSON.stringify(native())}`,
    )
  }
  await input.type(`${origin}${path}`)
  await input.press('Return')
  return probe.waitFor({
    read: async () => {
      const state = await probe.host()
      const pane = activePaneOf(state)
      return pane?.url === `${origin}${path}` && pane.loading === false ? state : null
    },
    message: `address navigation never reached ${path}`,
  })
}

export async function provePageTools({ probe, input, origin, win, commands, native = () => ({}) }) {
  const bounds = () => win.getContentBounds()
  const state = await probe.host()
  const activePath = pathOfUrl(activeUrlOf(state))
  if (activePath !== '/b') {
    if (activePath !== '') {
      const current = probe.pageOfPath(activePath)
      if (current !== undefined) {
        const field = await probe.pointAtPage({
          contents: current,
          selector: '#field',
          bounds,
          input,
        })
        await input.click(field)
        await probe.waitFor({
          read: async () => (await probe.pageState(current)).focused,
          message: 'the active page never took focus for address navigation',
        })
      }
    }
    await navigate({ probe, input, origin, path: '/b', native, bounds })
  }
  const page = await focusPage({ probe, input, path: '/b', bounds })

  const hostZoom = win.webContents.getZoomLevel()
  const start = page.getZoomLevel()
  await input.chord({ key: 'plus' })
  await probe.waitFor({
    read: () => page.getZoomLevel() > start,
    message: 'Cmd+Plus did not zoom the website',
  })
  assert(
    Math.abs(page.getZoomLevel() - (start + 0.5)) < 0.001,
    `zoom step was ${page.getZoomLevel() - start}`,
  )
  await input.chord({ key: 'minus' })
  await probe.waitFor({
    read: () => Math.abs(page.getZoomLevel() - start) < 0.001,
    message: 'Cmd+Minus did not zoom back out',
  })
  await input.chord({ key: 'plus' })
  await probe.waitFor({
    read: () => page.getZoomLevel() > start,
    message: 'a second Cmd+Plus did nothing',
  })
  await input.chord({ key: '0' })
  await probe.waitFor({
    read: () => page.getZoomLevel() === 0,
    message: 'Cmd+0 did not reset the zoom',
  })
  assert(
    win.webContents.getZoomLevel() === hostZoom,
    'zoom changed the trusted host instead of the website',
  )

  await input.chord({ key: 'f' })
  const opened = await probe.waitFor({
    read: async () => {
      const held = await probe.host()
      return held.findOpen && held.active === 'Find in page' ? held : null
    },
    message: 'CmdF did not focus the find bar',
  })
  assert(opened.findStatus === 'Find in page', `empty find status was ${opened.findStatus}`)
  await input.type('needle')
  const found = await probe.waitFor({
    read: async () => {
      const held = await probe.host()
      return held.findStatus?.includes('of 3') ? held : null
    },
    message: 'find never reported the three page matches',
  })
  assert(/^\d of 3$/.test(found.findStatus ?? ''), `find status was ${found.findStatus}`)
  await input.chord({ key: 'g' })
  const next = await probe.waitFor({
    read: async () => {
      const held = await probe.host()
      return held.findStatus !== found.findStatus ? held : null
    },
    message: 'CmdG did not move to the next match',
  })
  assert(next.findStatus?.includes('of 3'), 'the next match changed the total count')
  await input.chord({ key: 'g', shift: true })
  await probe.waitFor({
    read: async () => (await probe.host()).findStatus === found.findStatus,
    message: 'ShiftCmdG did not return to the previous match',
  })
  await input.press('Escape')
  await probe.waitFor({
    read: async () => (await probe.host()).findOpen === false,
    message: 'Escape did not close the find bar',
  })
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).focused,
    message: 'closing find did not return the keyboard to the page',
  })
  const escapesBefore = (await probe.pageState(page)).escapes
  await input.press('Escape')
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).escapes > escapesBefore,
    message: 'the page keyboard was not returned after find',
  })

  await input.chord({ key: 'l' })
  await probe.waitFor({
    read: async () => (await probe.host()).active === 'Address',
    message: 'address never focused',
  })
  await input.type(`${origin}/slow`)
  await input.press('Return')
  await probe.waitFor({
    read: async () => {
      const held = await probe.host()
      return activePaneOf(held)?.loading === true ? held : null
    },
    message: 'the slow page never started loading',
  })
  await input.press('Escape')
  const stopped = await probe.waitFor({
    read: async () => {
      const held = await probe.host()
      const pane = activePaneOf(held)
      return pane !== undefined && pane.loading === false && pane.error === null ? held : null
    },
    message: 'Escape did not stop the slow load as a non-error',
  })
  assert(win.isDestroyed() !== true, 'stopping the load destroyed the window')
  assert(stopped.model.tabs.length > 0, 'stopping the load closed the tab')

  await navigate({ probe, input, origin, path: '/b', native, bounds })
  const restored = await focusPage({ probe, input, path: '/b', bounds })
  const beforeEscapes = (await probe.pageState(restored)).escapes
  const marker = commands.length
  await input.press('Escape')
  await probe.waitFor({
    read: async () => (await probe.pageState(restored)).escapes > beforeEscapes,
    message: 'a loaded page did not receive a plain Escape',
  })
  assert(
    commands.slice(marker).every((command) => command.kind !== 'stop'),
    'site Escape was consumed as a stop command',
  )

  return { zoom: { start, host: hostZoom, reset: page.getZoomLevel() }, find: found.findStatus }
}
