import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import {
  axTree,
  fakeContents,
  fakeImage,
  methodCallsOf,
  signInContents,
} from './browser-action-fixture.js'

describe('snapshot', () => {
  test('lists controls, headings and landmarks from the accessibility tree', async () => {
    const { contents } = signInContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(result.ok).toBe(true)
    expect(result.message).toBe(
      [
        'Page: Sign in',
        'URL: https://example.org/login',
        '- heading "Welcome back" [h1]',
        '- navigation @e1',
        '  - link "Docs" @e2',
        '  - link "Pricing" @e3',
        '- main @e4',
        '  - textbox "Email" @e5 value="a@b.co" required',
        '  - checkbox "Remember me" @e6 unchecked',
        '  - button "Sign in" @e7 disabled',
      ].join('\n'),
    )
    expect(result.message).not.toContain('Atlas loads MCP servers')
  })

  test('adds page text in full view and scopes to a ref', async () => {
    const { contents, state } = signInContents()
    const full = await runBrowserAction({
      webContents: contents,
      input: { action: 'snapshot', full: true },
    })
    expect(full.message).toContain('text: Atlas loads MCP servers')
    const scoped = await runBrowserAction({
      webContents: contents,
      input: { action: 'snapshot', ref: '@e4', full: true },
    })
    expect(scoped.ok).toBe(true)
    expect(scoped.message).toContain('- main @e4')
    expect(scoped.message).toContain('textbox "Email" @e5')
    expect(scoped.message).not.toContain('link "Docs"')
    expect(state.snapshots).toBe(2)
  })

  test('gives the one link inside a heading its own ref', async () => {
    const fake = fakeContents()
    fake.state.ax = axTree([
      {
        role: 'RootWebArea',
        name: 'List',
        backend: 1,
        children: [
          {
            role: 'heading',
            name: 'Fix tab titles',
            backend: 2,
            props: { level: 4 },
            children: [{ role: 'link', name: 'Fix tab titles', backend: 3 }],
          },
          {
            role: 'heading',
            name: 'Two actions',
            backend: 4,
            props: { level: 2 },
            children: [
              { role: 'link', name: 'Edit', backend: 5 },
              { role: 'button', name: 'Delete', backend: 6 },
            ],
          },
          { role: 'heading', name: 'Plain', backend: 7, props: { level: 3 } },
          {
            role: 'heading',
            name: 'Installation Permalink',
            backend: 8,
            props: { level: 2 },
            children: [
              { role: 'StaticText', name: 'Installation', backend: 9 },
              { role: 'link', name: 'Permalink', backend: 10 },
            ],
          },
        ],
      },
    ])
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'snapshot' },
    })
    expect(result.message.split('\n').slice(2)).toEqual([
      '- link "Fix tab titles" @e1 [h4]',
      '- heading "Two actions" [h2]',
      '  - link "Edit" @e2',
      '  - button "Delete" @e3',
      '- heading "Plain" [h3]',
      '- heading "Installation Permalink" [h2]',
      '  - link "Permalink" @e4',
    ])
    const clicked = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'snapshot', ref: 'e1' },
    })
    expect(clicked.ok).toBe(true)
  })

  test('keeps inspect working as an alias of snapshot', async () => {
    const { contents } = signInContents()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'inspect' } })
    expect(result.message).toBe(
      (await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })).message,
    )
  })

  test('reports the scroll position and an empty page', async () => {
    const { contents, state } = signInContents()
    state.ax = []
    state.scrollMax = 900
    const result = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(result.message).toContain('Scrolled 0 of 900')
    expect(result.message).toContain('(no readable content)')
  })

  test('reports a ref that is not in the ref table', async () => {
    const { contents } = signInContents()
    const gone = await runBrowserAction({
      webContents: contents,
      input: { action: 'snapshot', ref: 'e7' },
    })
    expect(gone).toEqual({
      ok: false,
      message: 'Ref e7 is no longer on the page. Take a new snapshot.',
    })
  })

  test('fails when the accessibility tree cannot be read', async () => {
    const { contents, state } = fakeContents()
    state.cdp = (call) =>
      call.method === 'Accessibility.getFullAXTree'
        ? new Error('no accessibility tree')
        : { frameTree: { frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/' } } }
    const result = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(result).toEqual({ ok: false, message: 'The page could not be read' })
  })

  test('attaches the debugger once and keeps it for the next snapshot', async () => {
    const { contents, state } = signInContents()
    await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(state.attachCalls).toBe(1)
    expect(state.attached).toBe(true)
    expect(methodCallsOf(state, 'Accessibility.getFullAXTree').length).toBe(2)
  })

  test('re-attaches after a forced debugger detach', async () => {
    const { contents, state } = signInContents()
    await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    contents.debugger.detach()
    expect(state.attached).toBe(false)
    const again = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(again.ok).toBe(true)
    expect(state.attachCalls).toBe(2)
  })
})

describe('iframes', () => {
  const frameTree = {
    frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/app' },
    childFrames: [
      { frame: { id: 'F2', loaderId: 'L2', url: 'https://example.com/frame', parentId: 'F1' } },
    ],
  }

  const outerAx = () =>
    axTree([
      {
        role: 'RootWebArea',
        name: 'Outer',
        backend: 1,
        children: [
          { role: 'button', name: 'Outer button', backend: 2 },
          { role: 'Iframe', name: 'Same frame', backend: 3 },
        ],
      },
    ])

  const innerAx = () =>
    axTree([
      {
        role: 'RootWebArea',
        name: 'Inner',
        backend: 11,
        children: [
          { role: 'heading', name: 'Inner heading', backend: 12, props: { level: 2 } },
          { role: 'button', name: 'Inner button', backend: 13 },
        ],
      },
    ])

  const withFrame = () => {
    const fake = fakeContents({ url: 'https://example.com/app' })
    fake.state.ax = outerAx()
    fake.state.frameTree = frameTree
    fake.state.frameAx = { F2: innerAx() }
    fake.state.frameIds = { 3: 'F2' }
    return fake
  }

  test('inlines a same-process iframe under its iframe line', async () => {
    const { contents } = withFrame()
    const result = await runBrowserAction({ webContents: contents, input: { action: 'snapshot' } })
    expect(result.message).toBe(
      [
        'Page: Fixture',
        'URL: https://example.com/app',
        '- button "Outer button" @e1',
        '- iframe "Same frame" @e2',
        '  - heading "Inner heading" [h2]',
        '  - button "Inner button" @e3',
      ].join('\n'),
    )
  })

  test('inlines a cross-origin frame through its own CDP session', async () => {
    const fake = withFrame()
    fake.state.childSessions = ['S9']
    fake.state.frameAx = {}
    fake.state.sessionTrees = {
      S9: { frame: { id: 'F9', loaderId: 'L9', url: 'http://localhost:2/frame', parentId: 'F1' } },
    }
    fake.state.sessionAx = {
      S9: axTree([
        {
          role: 'RootWebArea',
          name: 'Cross',
          backend: 21,
          children: [{ role: 'button', name: 'Inside cross', backend: 22 }],
        },
      ]),
    }
    fake.state.frameIds = { 3: 'F9' }
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'snapshot' },
    })
    expect(result.message).toContain('- iframe "Same frame" @e2')
    expect(result.message).toContain('  - button "Inside cross" @e3')
  })

  test('does not read a frame nested deeper than four', async () => {
    const fake = fakeContents({ url: 'https://example.com/app' })
    fake.state.ax = axTree([
      {
        role: 'RootWebArea',
        name: 'Deep',
        backend: 1,
        children: [{ role: 'Iframe', name: 'Frame 1', backend: 3 }],
      },
    ])
    fake.state.frameTree = {
      frame: { id: 'F1', loaderId: 'L1', url: 'https://example.com/app' },
      childFrames: [
        { frame: { id: 'F2', loaderId: 'L2', url: 'https://example.com/2', parentId: 'F1' } },
        { frame: { id: 'F3', loaderId: 'L3', url: 'https://example.com/3', parentId: 'F2' } },
        { frame: { id: 'F4', loaderId: 'L4', url: 'https://example.com/4', parentId: 'F3' } },
        { frame: { id: 'F5', loaderId: 'L5', url: 'https://example.com/5', parentId: 'F4' } },
      ],
    }
    fake.state.frameIds = { 3: 'F2', 13: 'F3', 23: 'F4', 33: 'F5' }
    fake.state.frameAx = {
      F2: axTree([
        {
          role: 'RootWebArea',
          name: 'Inner 2',
          backend: 11,
          children: [{ role: 'Iframe', name: 'Frame 2', backend: 13 }],
        },
      ]),
      F3: axTree([
        {
          role: 'RootWebArea',
          name: 'Inner 3',
          backend: 21,
          children: [{ role: 'Iframe', name: 'Frame 3', backend: 23 }],
        },
      ]),
      F4: axTree([
        {
          role: 'RootWebArea',
          name: 'Inner 4',
          backend: 31,
          children: [{ role: 'Iframe', name: 'Frame 4', backend: 33 }],
        },
      ]),
      F5: axTree([{ role: 'RootWebArea', name: 'Inner 5', backend: 41, children: [] }]),
    }
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'snapshot' },
    })
    expect(result.message).toContain('iframe "Frame 1"')
    expect(result.message).toContain('  - iframe "Frame 2" @')
    expect(result.message).toContain('    - iframe "Frame 3" @')
    expect(result.message).toContain('iframe "Frame 4" @')
    expect(result.message).toContain('(not readable: use screenshot and x/y)')
  })
})

describe('screenshot', () => {
  test('returns a JPEG resized to the CSS viewport', async () => {
    const { contents, state } = fakeContents({ size: { width: 800, height: 450 } })
    const shot = fakeImage({ width: 1600, height: 900 })
    state.capture = async () => shot.image
    const result = await runBrowserAction({
      webContents: contents,
      input: { action: 'screenshot' },
    })
    expect(result.ok).toBe(true)
    expect(result.message).toBe('Captured 800x450 viewport')
    expect(shot.state.resized).toEqual({ width: 800, height: 450 })
    expect(shot.state.quality).toBe(80)
    expect(result.jpeg).toBe(Buffer.from('jpeg-bytes').toString('base64'))
  })
})
