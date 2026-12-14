import { activePaneIdOf, activePaneOf, assert } from './shortcut-scenario-support.js'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const nativeRectOf = ({ win, contents }) => {
  const walk = (view, offset) => {
    const bounds = view.getBounds()
    const at = { x: offset.x + bounds.x, y: offset.y + bounds.y }
    if (view.webContents === contents) {
      return {
        x: at.x,
        y: at.y,
        width: bounds.width,
        height: bounds.height,
        visible: view.getVisible?.(),
      }
    }
    for (const child of view.children ?? []) {
      const found = walk(child, at)
      if (found !== undefined) return found
    }
    return undefined
  }
  return walk(win.contentView, { x: 0, y: 0 }) ?? null
}

const countDowns = (contents) => {
  const count = { downs: 0 }
  contents.on('input-event', (_event, input) => {
    if (input.type === 'mouseDown') count.downs += 1
  })
  return count
}

const within = async ({ read, timeout }) => {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (await read()) return Date.now() - started
    await sleep(25)
  }
  return null
}

export async function proveFirstClick({ probe, input, origin, win, native, activateWindow, os }) {
  const initial = await probe.waitFor({
    read: async () => {
      const state = await probe.host()
      if (state.ready !== true || state.model.activeId !== 'tab-1') return null
      const pane = activePaneOf(state)
      return pane?.url === `${origin}/a` && pane.loading === false ? state : null
    },
    message: 'initial /a page never arrived in the native pane',
  })
  const pageA = probe.pageOfPath('/a')
  assert(pageA !== undefined, 'no native page exists for /a')
  const host = countDowns(win.webContents)
  const page = countDowns(pageA)
  const gate = process.env.ATLAS_FIRST_CLICK_GATE ?? 'none'
  activateWindow()
  pageA.focus()
  await probe.waitFor({
    read: async () => {
      const state = await probe.pageState(pageA)
      const slots = native()
      const front = gate === 'frontmost' ? (await input.frontmostPid()) === process.pid : true
      return win.isFocused() === true &&
        pageA.isFocused() === true &&
        state.focused === true &&
        slots.overlay === false &&
        slots.focus === activePaneIdOf(initial) &&
        front
        ? state
        : null
    },
    message: 'the native page never became the focused keyboard target',
  })
  const frontBefore = await input.frontmostPid()
  const field = await probe.clickPage({
    contents: pageA,
    selector: '#field',
    bounds: () => win.getContentBounds(),
  })
  const hostState = await probe.host()
  const before = await probe.pageState(pageA)
  const facts = {
    gate,
    pid: process.pid,
    frontBefore,
    point: field,
    slot: hostState.slot,
    nativeRect: nativeRectOf({ win, contents: pageA }),
    contentBounds: win.getContentBounds(),
  }
  await input.click(field)
  const domMs = await within({
    read: async () => (await probe.pageState(pageA)).clicks > before.clicks,
    timeout: 3000,
  })
  facts.first = {
    domMs,
    hostDowns: host.downs,
    pageDowns: page.downs,
    frontAfter: await input.frontmostPid(),
    active: (await probe.pageState(pageA)).active,
  }
  if (domMs === null) {
    const display = await os
      .shot({
        box: { x: 0, y: 0, width: 1920, height: 1080 },
        name: `first-click-miss-${process.env.ATLAS_FIRST_CLICK_ITERATION ?? '0'}`,
      })
      .catch((error) => String(error))
    facts.first.shot = typeof display === 'string' ? display : 'saved'
    const beforeSecond = await probe.pageState(pageA)
    await input.click(field)
    facts.second = {
      domMs: await within({
        read: async () => (await probe.pageState(pageA)).clicks > beforeSecond.clicks,
        timeout: 3000,
      }),
      hostDowns: host.downs,
      pageDowns: page.downs,
    }
  }
  await input.chord({ key: 'l' })
  facts.chord = {
    addressMs: await within({
      read: async () => (await probe.host()).active === 'Address',
      timeout: 3000,
    }),
  }
  const link = await probe.clickPage({
    contents: pageA,
    selector: '#link',
    bounds: () => win.getContentBounds(),
  })
  const beforeLink = await probe.pageState(pageA)
  const linkDowns = { host: host.downs, page: page.downs }
  await input.click(link)
  facts.link = {
    ms: await within({
      read: async () => {
        const state = await probe.host()
        return state.address === `${origin}/b`
      },
      timeout: 3000,
    }),
    clicksBefore: beforeLink.clicks,
    hostDowns: host.downs - linkDowns.host,
    pageDowns: page.downs - linkDowns.page,
  }
  facts.settles = input.settles()
  return facts
}
