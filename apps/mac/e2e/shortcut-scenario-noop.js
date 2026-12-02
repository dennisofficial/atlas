import { activeUrlOf, assert, clickVisible, pathOfUrl } from './shortcut-scenario-support.js'

export async function proveNoop({ probe, input, win, commands }) {
  const before = await probe.host()
  const selectedId = before.model.activeId
  assert(selectedId !== null && selectedId !== undefined, 'no tab is selected for the NOOP check')
  const page = probe.pageOfPath(pathOfUrl(activeUrlOf(before)))
  assert(page !== undefined, 'no native page exists for the NOOP check')
  const pageId = page.id

  const composer = await probe.rectOf('#composer')
  assert(composer !== null, 'the composer textarea is missing')
  await clickVisible({
    input,
    rect: composer,
    bounds: win.getContentBounds(),
    label: 'the composer textarea',
  })
  await probe.waitFor({
    read: async () => (await probe.host()).active === 'Composer',
    message: 'the composer never took focus',
  })

  const marker = commands.length
  await input.chord({ key: 'w' })
  await new Promise((resolve) => setTimeout(resolve, 400))
  const after = await probe.host()

  assert(after.model.activeId === selectedId, 'CmdW outside the browser changed the selected tab')
  assert(
    after.model.tabs.length === before.model.tabs.length,
    'CmdW outside the browser closed a tab',
  )
  assert(after.address === before.address, 'CmdW outside the browser changed the address')
  assert(win.isDestroyed() !== true, 'CmdW outside the browser destroyed the window')
  assert(win.isVisible() === true, 'CmdW outside the browser hid the window')
  assert(after.active === 'Composer', 'CmdW stole focus from the composer')
  assert(
    commands.slice(marker).every((command) => command.kind !== 'close'),
    'CmdW outside the browser reached a native tab close',
  )
  assert(
    probe.pages().some((contents) => contents.id === pageId),
    'CmdW outside the browser released the native page',
  )

  return { tabs: after.model.tabs.length, active: after.active }
}
