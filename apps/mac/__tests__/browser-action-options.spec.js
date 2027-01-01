import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { axTree, fakeContents } from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const pageOf = (children) =>
  axTree([{ role: 'RootWebArea', name: 'Accounts', backend: 1, children }])

const option = ({ name, backend, props }) => ({
  role: 'option',
  name,
  backend,
  ...(props === undefined ? {} : { props }),
  children: [{ role: 'StaticText', name, backend: backend + 1000 }],
})

const accounts = () => ({
  role: 'listbox',
  name: 'Accounts',
  backend: 10,
  children: [
    option({ name: 'a@example.com', backend: 11, props: { selected: 'true' } }),
    option({ name: 'b@example.com', backend: 12, props: { disabled: 'true' } }),
  ],
})

const nativeSelect = () => ({
  role: 'combobox',
  name: 'Country',
  value: 'France',
  backend: 20,
  children: [
    {
      role: 'MenuListPopup',
      backend: 21,
      children: [
        option({ name: 'France', backend: 22, props: { selected: 'true' } }),
        {
          role: 'group',
          name: 'Americas',
          backend: 23,
          children: [option({ name: 'Canada', backend: 24 })],
        },
      ],
    },
  ],
})

const contentsWith = (children) => {
  const fake = fakeContents()
  fake.state.ax = pageOf(children)
  return fake
}

const refIn = (message, pattern) => new RegExp(`${pattern} @(e\\d+)`).exec(message)?.[1]

describe('options of a custom dropdown', () => {
  test('carry a ref and keep their selected and disabled states', async () => {
    const fake = contentsWith([accounts()])
    const { message } = await run(fake, { action: 'snapshot' })
    expect(message).toMatch(/ {2}- option "a@example\.com" @e\d+ selected/)
    expect(message).toMatch(/ {2}- option "b@example\.com" @e\d+ disabled/)
  })

  test('are listed when a group holds them', async () => {
    const fake = contentsWith([
      {
        role: 'listbox',
        name: 'Accounts',
        backend: 10,
        children: [
          {
            role: 'group',
            name: 'Recent',
            backend: 11,
            children: [option({ name: 'grouped@example.com', backend: 12 })],
          },
        ],
      },
    ])
    const { message } = await run(fake, { action: 'snapshot' })
    expect(message).toMatch(/option "grouped@example\.com" @e\d+/)
  })

  test('are listed under a custom combobox with refs', async () => {
    const fake = contentsWith([
      {
        role: 'combobox',
        name: 'Project',
        backend: 30,
        children: [option({ name: 'atlas', backend: 31 })],
      },
    ])
    const { message } = await run(fake, { action: 'snapshot' })
    expect(message).toMatch(/option "atlas" @e\d+/)
  })

  test('have a ref outside a listbox too', async () => {
    const fake = contentsWith([option({ name: 'loose', backend: 40 })])
    const { message } = await run(fake, { action: 'snapshot' })
    expect(message).toMatch(/option "loose" @e\d+/)
  })

  test('take refs in a listbox that a select shows inline', async () => {
    const fake = contentsWith([
      {
        role: 'listbox',
        name: 'Toppings',
        backend: 50,
        children: [option({ name: 'Basil', backend: 51 })],
      },
    ])
    const { message } = await run(fake, { action: 'snapshot' })
    expect(message).toMatch(/option "Basil" @e\d+/)
  })

  test('are clicked by a role and name locator', async () => {
    const fake = contentsWith([accounts()])
    const result = await run(fake, { action: 'click', role: 'option', name: 'a@example.com' })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toMatch(/^Clicked e\d+ \(option "a@example\.com"\)\.$/)
    expect(fake.state.inputs.map((event) => event.type)).toContain('mouseDown')
  })

  test('are reachable by locator past the option limit of the snapshot', async () => {
    const names = [...Array.from({ length: 40 }, (_, index) => `Nigeria ${index}`), 'Niger']
    const fake = contentsWith([
      {
        role: 'listbox',
        name: 'Countries',
        backend: 60,
        children: names.map((name, index) => option({ name, backend: 100 + index })),
      },
    ])
    const snapshot = await run(fake, { action: 'snapshot' })
    expect(snapshot.message).toContain('(11 more options: snapshot ref')
    const result = await run(fake, { action: 'click', role: 'option', name: 'Niger' })
    expect(result.message.split('\n')[0]).toMatch(/^Clicked e\d+ \(option "Niger"\)\.$/)
  })

  test('arrive in a change report with their refs', async () => {
    const fake = contentsWith([{ role: 'button', name: 'Choose account', backend: 5 }])
    fake.state.afterAx = pageOf([
      { role: 'button', name: 'Choose account', backend: 5 },
      accounts(),
    ])
    const snapshot = await run(fake, { action: 'snapshot' })
    const button = refIn(snapshot.message, 'button "Choose account"')
    const result = await run(fake, { action: 'click', ref: button })
    expect(result.message).toMatch(/option "a@example\.com" @e\d+ selected/)
  })
})

describe('options of a native select popup', () => {
  test('stay without a ref, grouped ones included', async () => {
    const fake = contentsWith([nativeSelect()])
    const { message } = await run(fake, { action: 'snapshot' })
    expect(message).toContain('- option "France" selected')
    expect(message).toContain('- option "Canada"')
    expect(message).not.toMatch(/option "[^"]+" @e/)
  })

  test('send a click locator to the select action', async () => {
    const fake = contentsWith([nativeSelect()])
    const snapshot = await run(fake, { action: 'snapshot' })
    const select = refIn(snapshot.message, 'combobox "Country"')
    const result = await run(fake, { action: 'click', role: 'option', name: 'canada' })
    expect(result).toEqual({
      ok: false,
      message: `That option is in a native select, so it cannot be clicked. Use select with ref ${select} (combobox "Country") and text "Canada".`,
    })
    expect(fake.state.inputs).toEqual([])
  })

  test('are named when the locator gives only a name', async () => {
    const fake = contentsWith([nativeSelect()])
    const result = await run(fake, { action: 'click', name: 'Canada' })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('That option is in a native select')
  })

  test('give way to a clickable option of the same name', async () => {
    const fake = contentsWith([
      nativeSelect(),
      {
        role: 'listbox',
        name: 'Custom',
        backend: 70,
        children: [option({ name: 'Canada', backend: 71 })],
      },
    ])
    const result = await run(fake, { action: 'click', role: 'option', name: 'Canada' })
    expect(result.ok).toBe(true)
  })
})
