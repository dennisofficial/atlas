import { activePaneOf, activeUrlOf, assert, pathOfUrl } from './shortcut-scenario-support.js'

export async function proveNavigation({ probe, input, origin, loads, hostLoads, win }) {
  const bounds = () => win.getContentBounds()
  let last
  let initial
  try {
    initial = await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        last = state
        if (state.ready !== true || state.model.activeId !== 'tab-1') return null
        const pane = activePaneOf(state)
        return pane?.url === `${origin}/a` && pane.loading === false ? state : null
      },
      message: 'initial /a page never arrived in the native pane',
    })
  } catch (error) {
    throw new Error(`${error.message}\nhost: ${JSON.stringify(last)}`)
  }

  const pageA = probe.pageOfPath('/a')
  assert(pageA !== undefined, 'no native page exists for /a')

  const field = await probe.clickPage({ contents: pageA, selector: '#field', bounds })
  await input.click(field)
  await input.type('abc')
  const typed = await probe.pageState(pageA)
  assert(typed.field === 'abc', `page field held ${typed.field} after typing`)
  assert(typed.focused === true, 'the OS click did not focus the native page')

  await input.chord({ key: 'l' })
  const address = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.active === 'Address' ? state : null
    },
    message: 'CmdL did not focus the address input',
  })
  assert(
    address.selection !== null &&
      address.selection.start === 0 &&
      address.selection.end === address.selection.length &&
      address.selection.length === (address.address ?? '').length,
    'CmdL did not select the whole address',
  )

  const link = await probe.clickPage({ contents: pageA, selector: '#link', bounds })
  await input.click(link)
  const onB = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      if (activeUrlOf(state) !== `${origin}/b`) return null
      return probe.pageOfPath('/b') === undefined ? null : state
    },
    message: 'clicking the page anchor did not reach /b',
  })
  assert(onB.address === `${origin}/b`, `address showed ${onB.address} on /b`)

  await input.chord({ key: '[' })
  const back = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return activeUrlOf(state) === `${origin}/a` && probe.pageOfPath('/a') !== undefined
        ? state
        : null
    },
    message: 'Cmd[ did not go back to /a',
  })
  assert(back.address === `${origin}/a`, `address showed ${back.address} after back`)

  await input.chord({ key: ']' })
  let forwardLast
  let forward
  try {
    forward = await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        forwardLast = state
        return activeUrlOf(state) === `${origin}/b` && probe.pageOfPath('/b') !== undefined
          ? state
          : null
      },
      message: 'Cmd] did not go forward to /b',
    })
  } catch (error) {
    throw new Error(`${error.message}\nhost: ${JSON.stringify(forwardLast)}`)
  }
  assert(forward.address === `${origin}/b`, `address showed ${forward.address} after forward`)

  await input.chord({ key: 'l' })
  await probe.waitFor({
    read: async () => (await probe.host()).active === 'Address',
    message: 'address lost focus',
  })
  await input.type(`${origin}/c`)
  await input.press('Return')
  let typedLast
  let onC
  try {
    onC = await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        typedLast = state
        if (activeUrlOf(state) !== `${origin}/c`) return null
        const page = probe.pageOfPath('/c')
        if (page === undefined) return null
        return (await probe.pageState(page)).focused === true ? state : null
      },
      message: 'a typed address did not navigate to /c and return focus to the page',
    })
  } catch (error) {
    throw new Error(`${error.message}\nhost: ${JSON.stringify(typedLast)}`)
  }
  assert(onC.address === `${origin}/c`, `address showed ${onC.address} on /c`)

  const pageC = probe.pageOfPath('/c')
  assert(pageC !== undefined, 'no native page exists for /c')
  const beforeReload = loads.get(pageC) ?? 0
  await input.chord({ key: 'r' })
  await probe.waitFor({
    read: () => (loads.get(pageC) ?? 0) > beforeReload,
    message: 'CmdR did not reload the target website',
  })
  const beforeHard = loads.get(pageC) ?? 0
  await input.chord({ key: 'r', shift: true })
  await probe.waitFor({
    read: () => (loads.get(pageC) ?? 0) > beforeHard,
    message: 'CmdShiftR did not reload the target website',
  })
  assert(hostLoads() === 1, `the trusted host loaded ${hostLoads()} times`)
  assert(win.isVisible() === true, 'navigation hid the window')

  return {
    initialPath: pathOfUrl(initial.address),
    selectedAddress: address.selection,
    back: back.address,
    forward: forward.address,
    typedAddress: onC.address,
    pageField: typed.field,
    reloads: [(loads.get(pageC) ?? 0) - beforeHard, hostLoads()],
  }
}
