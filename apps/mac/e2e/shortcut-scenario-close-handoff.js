import { activeUrlOf, assert, pathOfUrl } from './shortcut-scenario-support.js'

const paneUrlOf = ({ state, id }) =>
  state.model.panes.find((pane) => pane.id === `pane:e2e:${id}`)?.url

const focusActive = async ({ probe, input, state, native, bounds }) => {
  const page = probe.pageOfPath(pathOfUrl(activeUrlOf(state)))
  if (page === undefined) return
  const field = await probe.pointAtPage({ contents: page, selector: '#field', bounds, input })
  await input.click(field)
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).focused && native().focus !== undefined,
    message: 'the active page never took focus',
  })
}

const openNativeTab = async ({ probe, input, origin, path, expected, native, bounds }) => {
  const before = native()
  await input.chord({ key: 't' })
  const after = native()
  let last
  try {
    await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        last = state
        return state.model.tabs.length === expected && state.active === 'Address' ? state : null
      },
      message: `CmdT did not open tab ${expected}`,
    })
  } catch (error) {
    throw new Error(
      `${error.message}\nhost: ${JSON.stringify(last)}\nnative: ${JSON.stringify({ before, after, now: native() })}`,
    )
  }
  await input.type(`${origin}${path}`)
  await input.press('Return')
  let loaded
  try {
    loaded = await probe.waitFor({
      read: async () => {
        const state = await probe.host()
        loaded = state
        const pane = state.model.panes.find(
          (held) => held.id === `pane:e2e:${state.model.activeId}`,
        )
        return pane?.url === `${origin}${path}` && pane.loading === false ? state : null
      },
      message: `tab ${expected} never loaded ${path}`,
    })
  } catch (error) {
    throw new Error(
      `${error.message}\nhost: ${JSON.stringify(loaded)}\nnative: ${JSON.stringify(native())}`,
    )
  }
  const page = probe.pageOfPath(path)
  assert(page !== undefined, `tab ${expected} has no native page`)
  await probe.waitFor({
    read: async () => (await probe.pageState(page)).focused,
    message: `tab ${expected} page never took focus`,
  })
}

export async function proveCloseHandoff({ probe, input, origin, win, native = () => ({}) }) {
  const bounds = () => win.getContentBounds()
  const start = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      if (state.ready !== true || state.model.tabs.length === 0) return null
      const pane = state.model.panes.find((held) => held.id === `pane:e2e:${state.model.activeId}`)
      return pane?.loading === false && pane.url !== '' ? state : null
    },
    message: 'the first native page never became ready',
  })
  await focusActive({ probe, input, state: start, native, bounds })
  const paths = ['/b', '/c']
  while ((await probe.host()).model.tabs.length < 3) {
    const count = (await probe.host()).model.tabs.length
    await openNativeTab({
      probe,
      input,
      origin,
      path: paths[count - 1],
      expected: count + 1,
      native,
      bounds,
    })
  }

  const three = await probe.host()
  assert(three.model.tabs.length === 3, 'expected three native tabs before the handoff')
  const ids = three.model.tabs.map((tab) => tab.id)
  const urls = three.model.tabs.map((tab) => tab.url)
  const pageIds = probe.pages().map((contents) => ({ id: contents.id, url: contents.getURL() }))

  await input.chord({ key: '1' })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.activeId === ids[0] ? state : null
    },
    message: 'Cmd1 did not select the first tab',
  })
  const pageA = probe.pageOfPath('/a')
  assert(pageA !== undefined, 'the first tab has no native page')
  await probe.waitFor({
    read: async () => (await probe.pageState(pageA)).focused,
    message: 'Cmd1 did not focus the first native page',
  })

  await input.chord({ key: 'w' })
  const afterFirst = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === 2 ? state : null
    },
    message: 'CmdW did not close the first tab',
  })
  const focusedAfterFirst = probe
    .pages()
    .filter((contents) => contents.isFocused())
    .map((contents) => contents.getURL())
  const nativeAfterFirst = native()
  const modelAfterFirst = afterFirst.model.tabs.map((tab) => tab.url)

  await input.chord({ key: 'w' })
  await new Promise((resolve) => setTimeout(resolve, 400))
  const afterSecond = await probe.host()
  const nativeAfterSecond = native()
  const aliveAfterSecond = probe.pages().map((contents) => contents.getURL())
  const evidence = {
    ids,
    urls,
    pageIds,
    focusedAfterFirst,
    nativeAfterFirst,
    nativeAfterSecond,
    modelAfterFirst,
    modelActiveAfterFirst: afterFirst.model.activeId,
    focusedAfterFirstDetail: afterFirst.model.tabs.map((tab) => ({
      id: tab.id,
      url: tab.url,
      paneUrl: paneUrlOf({ state: afterFirst, id: tab.id }),
    })),
    modelAfterSecond: afterSecond.model.tabs.map((tab) => tab.url),
    modelActiveAfterSecond: afterSecond.model.activeId,
    aliveAfterSecond,
  }

  assert(
    afterFirst.model.activeId === ids[1],
    `closing A selected ${afterFirst.model.activeId}, expected B (${ids[1]}). ${JSON.stringify(evidence)}`,
  )
  assert(
    focusedAfterFirst.includes(`${origin}/b`) && !focusedAfterFirst.includes(`${origin}/c`),
    `after closing A the focused native page was ${JSON.stringify(focusedAfterFirst)}, expected /b. ${JSON.stringify(evidence)}`,
  )
  assert(
    probe.pages().some((contents) => contents.id === pageA.id) === false,
    'the closed tab A page is still alive',
  )
  assert(
    evidence.modelAfterSecond.join(',') === `${origin}/c`,
    `the immediate second CmdW left model tabs ${JSON.stringify(evidence.modelAfterSecond)}, expected only /c. ${JSON.stringify(evidence)}`,
  )
  assert(
    aliveAfterSecond.join(',') === `${origin}/c`,
    `after the immediate second CmdW live pages were ${JSON.stringify(aliveAfterSecond)}, expected only /c. ${JSON.stringify(evidence)}`,
  )
  assert(win.isDestroyed() !== true, 'the close handoff destroyed the window')
  assert(win.isVisible() === true, 'the close handoff hid the window')
  return evidence
}
