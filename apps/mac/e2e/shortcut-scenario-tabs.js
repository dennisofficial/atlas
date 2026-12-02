import {
  activePaneOf,
  activeUrlOf,
  assert,
  clickVisible,
  pathOfUrl,
  tabUrlOf,
} from './shortcut-scenario-support.js'

const paneOfTab = ({ state, id }) => state.model.panes.find((pane) => pane.id === `pane:e2e:${id}`)

export async function proveTabs({ probe, input, origin, win }) {
  const bounds = () => win.getContentBounds()
  const first = await probe.host()
  assert(first.model.tabs.length === 1, `started with ${first.model.tabs.length} tabs`)

  await input.chord({ key: 't' })
  const second = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      const ids = state.model.tabs.map((tab) => tab.id)
      return state.model.tabs.length === 2 &&
        state.model.activeId === 'tab-2' &&
        state.active === 'Address' &&
        new Set(ids).size === ids.length
        ? state
        : null
    },
    message: 'CmdT did not create one saved tab and focus the address',
  })
  assert(second.model.tabs.length === 2, 'CmdT created more than one tab')

  await input.type(`${origin}/b`)
  await input.press('Return')
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      const pane = paneOfTab({ state, id: 'tab-2' })
      return pane?.url === `${origin}/b` && pane.loading === false ? state : null
    },
    message: 'the second tab never loaded /b',
  })

  await input.chord({ key: 't' })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === 3 &&
        state.model.activeId === 'tab-3' &&
        state.active === 'Address'
        ? state
        : null
    },
    message: 'the third CmdT tab never opened',
  })
  await input.type(`${origin}/c`)
  await input.press('Return')
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      const pane = paneOfTab({ state, id: 'tab-3' })
      return pane?.url === `${origin}/c` && pane.loading === false ? state : null
    },
    message: 'the third tab never loaded /c',
  })

  const cycles = []
  const cycle = async ({ chord, expected, message }) => {
    await input.chord(chord)
    const state = await probe.waitFor({
      read: async () => {
        const held = await probe.host()
        return held.model.activeId === expected ? held : null
      },
      message,
    })
    assert(
      state.address === tabUrlOf({ state, id: expected }),
      `${message}: address showed ${state.address}`,
    )
    cycles.push(expected)
  }
  await cycle({
    chord: { key: 'Tab', control: true },
    expected: 'tab-1',
    message: 'CtrlTab did not cycle to the first tab',
  })
  await cycle({
    chord: { key: 'Tab', control: true, shift: true },
    expected: 'tab-3',
    message: 'CtrlShiftTab did not cycle back',
  })
  await cycle({
    chord: { key: ']', shift: true },
    expected: 'tab-1',
    message: 'CmdShift] did not cycle forward',
  })
  await cycle({
    chord: { key: '[', shift: true },
    expected: 'tab-3',
    message: 'CmdShift[ did not cycle back',
  })
  await cycle({
    chord: { key: '1' },
    expected: 'tab-1',
    message: 'Cmd1 did not select the first tab',
  })
  await cycle({
    chord: { key: '9' },
    expected: 'tab-3',
    message: 'Cmd9 did not select the last tab',
  })

  const selected = await probe.host()
  const selectedId = selected.model.activeId
  const selectedPage = probe.pageOfPath(pathOfUrl(activeUrlOf(selected)))
  assert(selectedPage !== undefined, 'selected tab has no native page')
  await probe.waitFor({
    read: async () => (await probe.pageState(selectedPage)).focused,
    message: 'selected native page never took focus',
  })
  const selectedPageId = selectedPage.id
  const tabsBefore = selected.model.tabs.length

  await input.chord({ key: 'w' })
  const closed = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === tabsBefore - 1 && state.model.activeId !== selectedId
        ? state
        : null
    },
    message: 'CmdW without a mouse click did not close the selected tab',
  })
  assert(
    closed.model.tabs.some((tab) => tab.id === selectedId) === false,
    'the closed tab stayed in the model',
  )
  assert(
    probe.pages().some((contents) => contents.id === selectedPageId) === false,
    'the closed tab native page is still alive',
  )
  assert(win.isDestroyed() !== true, 'CmdW destroyed the window')
  assert(win.isVisible() === true, 'CmdW hid the window')

  let remaining = closed.model.tabs.length
  while (remaining > 0) {
    const state = await probe.host()
    const page = probe.pageOfPath(pathOfUrl(activeUrlOf(state)))
    if (page !== undefined) {
      await probe.waitFor({
        read: async () => (await probe.pageState(page)).focused,
        message: 'next tab page never took focus for CmdW',
      })
    }
    await input.chord({ key: 'w' })
    const expected = remaining - 1
    await probe.waitFor({
      read: async () => (await probe.host()).model.tabs.length === expected,
      message: `CmdW did not reduce the tab count to ${expected}`,
    })
    remaining = expected
  }

  const empty = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.noTabs === true ? state : null
    },
    message: 'the No Tabs notice never appeared',
  })
  assert(empty.model.activeId === null, 'an active tab survived closing every tab')
  assert(win.isDestroyed() !== true, 'closing the last tab destroyed the window')
  assert(win.isVisible() === true, 'closing the last tab hid the window')
  assert(
    empty.activeText === 'New tab',
    `the empty browser focused ${empty.activeText} instead of the New tab button`,
  )
  await input.chord({ key: 'w' })
  await new Promise((resolve) => setTimeout(resolve, 400))
  const stillEmpty = await probe.host()
  assert(stillEmpty.model.tabs.length === 0, 'CmdW on the empty browser created a tab')
  assert(win.isVisible() === true, 'CmdW on the empty browser hid the window')

  await input.chord({ key: 't' })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === 1 && state.active === 'Address' ? state : null
    },
    message: 'CmdT after the last close did not open a focused tab',
  })
  assert(win.isVisible() === true, 'CmdT on the empty browser hid the window')
  await input.type(`${origin}/a`)
  await input.press('Return')
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      const pane = activePaneOf(state)
      return pane?.url === `${origin}/a` && pane.loading === false ? state : null
    },
    message: 'the keyboard recreated tab never loaded /a',
  })

  await input.chord({ key: 'w' })
  await probe.waitFor({
    read: async () => (await probe.host()).model.tabs.length === 0,
    message: 'CmdW did not return the recreated tab to the empty browser',
  })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.noTabs === true && state.activeText === 'New tab' ? state : null
    },
    message: 'the empty browser did not refocus the New tab button',
  })

  const emptyButton = await probe.rectOfText({
    selector: '[data-shortcut-browser] button',
    text: 'New tab',
  })
  assert(emptyButton !== null, 'the empty state New tab button is missing')
  await clickVisible({
    input,
    rect: emptyButton,
    bounds: bounds(),
    label: 'the empty New tab button',
  })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === 1 && state.active === 'Address' ? state : null
    },
    message: 'the empty state New tab button did not open a focused tab',
  })
  await input.type(`${origin}/a`)
  await input.press('Return')
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      const pane = activePaneOf(state)
      return pane?.url === `${origin}/a` && pane.loading === false ? state : null
    },
    message: 'the recreated tab never loaded /a',
  })

  const stripButton = await probe.rectOf('[data-shortcut-browser] button[aria-label="New tab"]')
  await clickVisible({
    input,
    rect: stripButton,
    bounds: bounds(),
    label: 'the tab strip New tab button',
  })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === 2 && state.active === 'Address' ? state : null
    },
    message: 'the tab strip New tab button did not open a tab',
  })

  await input.chord({ key: 't' })
  await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === 3 && state.active === 'Address' ? state : null
    },
    message: 'CmdT with the address focused did not open a tab',
  })

  await input.chord({ key: 'w' })
  const restored = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      return state.model.tabs.length === 2 ? state : null
    },
    message: 'CmdW did not close the newest empty tab',
  })
  assert(win.isVisible() === true, 'CmdW hid the window after the tab checks')

  return { cycles, newTab: second.model.activeId, remaining: restored.model.tabs.length }
}
