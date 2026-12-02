import { describe, expect, test } from 'bun:test'

import { createMenuTemplate } from '../app-menu.js'

const rolesOf = (template) => {
  const roles = []
  const walk = (items) => {
    for (const item of items) {
      if (item.role !== undefined) roles.push(item.role)
      if (Array.isArray(item.submenu)) walk(item.submenu)
    }
  }
  walk(template)
  return roles
}

const itemsOf = (template, label) => template.find((menu) => menu.label === label).submenu

const acceleratorsOf = (template) =>
  template.flatMap((menu) => (menu.submenu ?? []).filter((item) => item.accelerator !== undefined))

describe('the application menu', () => {
  test('never offers a role that closes, reloads or quits the Atlas window', () => {
    const template = createMenuTemplate({ dispatch: () => undefined, quit: () => undefined })
    const roles = rolesOf(template)
    expect(roles).not.toContain('close')
    expect(roles).not.toContain('reload')
    expect(roles).not.toContain('reloadIgnoringCache')
    expect(roles).not.toContain('quit')
  })

  test('keeps the normal editing and window roles', () => {
    const roles = rolesOf(createMenuTemplate({ dispatch: () => undefined, quit: () => undefined }))
    for (const role of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'minimize', 'zoom']) {
      expect(roles).toContain(role)
    }
  })

  test('quits through its own item and never the default quit role', () => {
    let quit = 0
    const template = createMenuTemplate({ dispatch: () => undefined, quit: () => (quit += 1) })
    const item = itemsOf(template, 'Atlas').find((one) => one.accelerator === 'CmdOrCtrl+Q')
    expect(item.role).toBeUndefined()
    item.click()
    expect(quit).toBe(1)
  })

  test('dispatches the browser intents on the documented accelerators', () => {
    const sent = []
    const dispatch = (intent) => sent.push(intent)
    const template = createMenuTemplate({ dispatch, quit: () => undefined })
    const byAccelerator = new Map(acceleratorsOf(template).map((item) => [item.accelerator, item]))
    const expected = {
      'CmdOrCtrl+W': 'close-tab',
      'CmdOrCtrl+T': 'new-tab',
      'CmdOrCtrl+[': 'back',
      'CmdOrCtrl+]': 'forward',
      'CmdOrCtrl+R': 'reload',
      'CmdOrCtrl+Shift+R': 'reload-ignore-cache',
      'CmdOrCtrl+L': 'focus-address',
      'CmdOrCtrl+Shift+]': 'next-tab',
      'CmdOrCtrl+Shift+[': 'previous-tab',
      'CmdOrCtrl+Plus': 'zoom-in',
      'CmdOrCtrl+-': 'zoom-out',
      'CmdOrCtrl+0': 'zoom-reset',
      'CmdOrCtrl+F': 'find',
      'CmdOrCtrl+G': 'find-next',
      'CmdOrCtrl+Shift+G': 'find-previous',
    }
    for (const [accelerator, action] of Object.entries(expected)) {
      byAccelerator.get(accelerator).click()
      expect(sent.at(-1)).toEqual({ action })
    }
  })

  test('selects a tab by its zero based index, the ninth meaning the last', () => {
    const sent = []
    const template = createMenuTemplate({
      dispatch: (intent) => sent.push(intent),
      quit: () => undefined,
    })
    const byAccelerator = new Map(acceleratorsOf(template).map((item) => [item.accelerator, item]))
    byAccelerator.get('CmdOrCtrl+1').click()
    byAccelerator.get('CmdOrCtrl+9').click()
    expect(sent).toEqual([
      { action: 'select-tab', index: 0 },
      { action: 'select-tab', index: 8 },
    ])
  })
})
