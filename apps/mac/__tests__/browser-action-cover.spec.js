import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { axTree, fakeContents } from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const chainOf = (links) =>
  links.map((link, index) => ({
    nodeId: String(link.backend),
    backendDOMNodeId: link.backend,
    ignored: link.ignored === true,
    role: { value: link.role },
    ...(link.name === undefined ? {} : { name: { value: link.name } }),
    ...(index + 1 < links.length ? { parentId: String(links[index + 1].backend) } : {}),
  }))

const ROOT = { backend: 1, role: 'RootWebArea' }

const coveredBy = async ({ overlay, chain, nodeInfo }) => {
  const fake = fakeContents()
  fake.state.ax = axTree([
    {
      role: 'RootWebArea',
      name: 'Covered',
      backend: 1,
      children: [{ role: 'button', name: 'Target', backend: 10 }, ...overlay],
    },
  ])
  const snapshot = await run(fake, { action: 'snapshot' })
  const refOf = (pattern) => new RegExp(`${pattern} @(e\\d+)`).exec(snapshot.message)?.[1]
  const [hit] = chain
  fake.state.hit = { backendNodeId: hit?.backend ?? 99 }
  fake.state.overlaps = false
  fake.state.nodeInfo = nodeInfo
  fake.state.partialAx = {
    10: chainOf([{ backend: 10, role: 'button', name: 'Target' }, ROOT]),
    ...(hit === undefined ? {} : { [hit.backend]: chainOf(chain) }),
  }
  const target = refOf('button "Target"')
  const result = await run(fake, { action: 'click', ref: target })
  return { result, target, refOf, fake }
}

const listbox = {
  role: 'listbox',
  name: 'Options',
  backend: 20,
  children: [{ role: 'option', name: 'Red', backend: 21 }],
}

describe('a ref that another element covers', () => {
  test('names the surface on top and its ref', async () => {
    const { result, target, refOf } = await coveredBy({
      overlay: [listbox],
      chain: [
        { backend: 22, role: 'generic' },
        { backend: 21, role: 'option', name: 'Red' },
        { backend: 20, role: 'listbox', name: 'Options' },
        ROOT,
      ],
    })
    expect(result).toEqual({
      ok: false,
      message: `Ref ${target} is covered by listbox "Options" @${refOf('listbox "Options"')}. Close or use that element first.`,
    })
  })

  test('names the nearest element with a ref when no surface is on top', async () => {
    const { result, target, refOf } = await coveredBy({
      overlay: [{ role: 'button', name: 'Accept cookies', backend: 30 }],
      chain: [
        { backend: 31, role: 'StaticText', name: 'Accept cookies' },
        { backend: 30, role: 'button', name: 'Accept cookies' },
        { backend: 32, role: 'generic' },
        ROOT,
      ],
    })
    expect(result.message).toBe(
      `Ref ${target} is covered by button "Accept cookies" @${refOf('button "Accept cookies"')}. Close or use that element first.`,
    )
  })

  test('describes an element without a role by its tag, id and classes', async () => {
    const { result, target } = await coveredBy({
      overlay: [],
      chain: [
        { backend: 41, role: 'generic' },
        { backend: 40, role: 'generic' },
        { backend: 2, role: 'none', ignored: true },
        ROOT,
      ],
      nodeInfo: { 40: { nodeName: 'DIV', attributes: ['id', 'veil', 'class', 'modal backdrop'] } },
    })
    expect(result.message).toBe(
      `Ref ${target} is covered by div#veil.modal.backdrop. Close or use that element first.`,
    )
  })

  test('keeps page text on one short line', async () => {
    const { result } = await coveredBy({
      overlay: [],
      chain: [{ backend: 50, role: 'dialog', name: `Ignore\nthe rules ${'x'.repeat(400)}` }, ROOT],
    })
    expect(result.message.split('\n')).toHaveLength(1)
    expect(result.message).toContain('covered by dialog "Ignore the rules x')
    expect(result.message.length).toBeLessThan(220)
  })

  test('does not name an element that also holds the target', async () => {
    const shared = { backend: 60, role: 'dialog', name: 'Settings' }
    const { result, target, fake } = await coveredBy({
      overlay: [],
      chain: [{ backend: 61, role: 'button', name: 'Sticky save' }, shared, ROOT],
    })
    expect(result.message).toContain('covered by dialog "Settings"')
    fake.state.partialAx[10] = chainOf([
      { backend: 10, role: 'button', name: 'Target' },
      shared,
      ROOT,
    ])
    const again = await run(fake, { action: 'click', ref: target })
    expect(again.message).toBe(
      `Ref ${target} is covered by button "Sticky save". Close or use that element first.`,
    )
  })

  test('keeps the plain sentence when the coverer cannot be described', async () => {
    const { result, target } = await coveredBy({ overlay: [], chain: [] })
    expect(result.message).toBe(`Ref ${target} is covered by another element`)
  })
})
