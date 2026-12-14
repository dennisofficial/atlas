import {
  activePaneIdOf,
  activePaneOf,
  activeUrlOf,
  assert,
  pathOfUrl,
} from './shortcut-scenario-support.js'

export async function proveNavigation({
  probe,
  input,
  origin,
  loads,
  hostLoads,
  win,
  native,
  activateWindow,
}) {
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

  const fieldTrace = async (stage) => {
    let host
    let page
    try {
      host = await probe.host()
    } catch (error) {
      host = { error: String(error) }
    }
    try {
      page = await probe.pageState(pageA)
    } catch (error) {
      page = { error: String(error) }
    }
    return {
      stage,
      windowFocused: win.isFocused() === true,
      pageContentsFocused: pageA.isFocused() === true,
      frontmost: { pid: await input.frontmostPid().catch(String), app: process.pid },
      bounds: win.getContentBounds(),
      native: native(),
      host: { active: host?.active ?? null, activeId: host?.model?.activeId ?? null },
      page,
    }
  }

  activateWindow()
  pageA.focus()
  try {
    await probe.waitFor({
      read: async () => {
        const page = await probe.pageState(pageA)
        const host = await probe.host()
        const slots = native()
        const frontmost = await input.frontmostPid()
        if (frontmost !== process.pid) activateWindow()
        return win.isFocused() === true &&
          frontmost === process.pid &&
          pageA.isFocused() === true &&
          page.focused === true &&
          slots.overlay === false &&
          slots.focus === activePaneIdOf(host)
          ? page
          : null
      },
      message: 'the native page never became the focused keyboard target',
    })
  } catch (error) {
    throw new Error(`${error.message}\n${JSON.stringify(await fieldTrace('activation'))}`)
  }

  const field = await probe.clickPage({ contents: pageA, selector: '#field', bounds })
  const initialNative = native()
  const beforeClick = await probe.pageState(pageA)
  await input.click(field)
  let activeField
  try {
    activeField = await probe.waitFor({
      read: async () => {
        const state = await probe.pageState(pageA)
        return state.active === 'field' &&
          state.focused === true &&
          state.clicks > beforeClick.clicks
          ? state
          : null
      },
      message: 'the OS click did not make the page field the active input target',
    })
  } catch (error) {
    throw new Error(`${error.message}\n${JSON.stringify(await fieldTrace('field-click'))}`)
  }

  await input.type('abc')
  let typed
  try {
    typed = await probe.waitFor({
      read: async () => {
        const state = await probe.pageState(pageA)
        return state.field === 'abc' ? state : null
      },
      message: 'typing abc did not reach the page field',
    })
  } catch (error) {
    throw new Error(`${error.message}\n${JSON.stringify(await fieldTrace('typing'))}`)
  }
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

  const tabId = initial.model.activeId
  const link = await probe.clickPage({ contents: pageA, selector: '#link', bounds })
  await input.click(link)
  let anchorLast
  let onB
  try {
    onB = await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        anchorLast = state
        if (activeUrlOf(state) !== `${origin}/b`) return null
        return probe.pageOfPath('/b') === undefined ? null : state
      },
      message: 'clicking the page anchor did not reach /b',
    })
  } catch (error) {
    throw new Error(`${error.message}\nhost: ${JSON.stringify(anchorLast)}`)
  }
  const pageB = probe.pageOfPath('/b')
  assert(pageB !== undefined, 'no native page exists for /b')
  assert(
    onB.model.activeId === tabId,
    `the anchor click switched active tabs from ${tabId} to ${onB.model.activeId}`,
  )
  assert(
    pageB.id === pageA.id,
    `the anchor click replaced native page ${pageA.id} with extra page ${pageB.id}`,
  )
  assert(
    probe.pages().length === 1,
    `the anchor click left ${probe.pages().length} native pages: ${JSON.stringify(probe.pages().map((contents) => contents.id))}`,
  )
  assert(onB.address === `${origin}/b`, `address showed ${onB.address} on /b`)

  await input.chord({ key: '[' })
  let backLast
  let back
  try {
    back = await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        backLast = state
        return activeUrlOf(state) === `${origin}/a` && probe.pageOfPath('/a') !== undefined
          ? state
          : null
      },
      message: 'Cmd[ did not go back to /a',
    })
  } catch (error) {
    throw new Error(`${error.message}\nhost: ${JSON.stringify(backLast)}`)
  }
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
    fieldInput: {
      beforeClick: {
        active: beforeClick.active,
        focused: beforeClick.focused,
        clicks: beforeClick.clicks,
      },
      afterClick: {
        active: activeField.active,
        focused: activeField.focused,
        clicks: activeField.clicks,
      },
      lastClickModifiers: activeField.lastClickModifiers,
      keys: typed.keys,
      initialNative,
      native: native(),
      windowFocused: win.isFocused() === true,
    },
    reloads: [(loads.get(pageC) ?? 0) - beforeHard, hostLoads()],
  }
}
