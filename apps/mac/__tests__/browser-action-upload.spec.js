import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { refFor } from '../browser-cdp-refs.js'
import { fakeContents, signInContents } from './browser-action-fixture.js'

const bytesOf = (text) => Buffer.from(text).toString('base64')

const fileOf = ({ name, text, mimeType = 'text/plain' }) => ({
  name,
  mimeType,
  base64: bytesOf(text),
})

const withRef = (fake) =>
  refFor({ webContents: fake.contents, frameId: 'F1', loaderId: 'L1', backendNodeId: 40 })

describe('upload', () => {
  test('sets the files on a file input', async () => {
    const fake = signInContents()
    fake.state.nodeInfo = { 40: { nodeName: 'INPUT', attributes: ['type', 'file', 'id', 'doc'] } }
    const ref = withRef(fake)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'upload', ref },
      files: [fileOf({ name: 'a.pdf', text: 'one' }), fileOf({ name: 'b.png', text: 'two' })],
      animate: false,
    })
    expect(result.ok).toBe(true)
    expect(result.message.split('\n')[0]).toBe(`Uploaded a.pdf, b.png to ${ref}.`)
    const call = fake.state.cdpCalls.find((entry) => entry.method === 'DOM.setFileInputFiles')
    expect(call.params.backendNodeId).toBe(40)
    expect(call.params.files).toHaveLength(2)
    expect(call.params.files[0].endsWith('a.pdf')).toBe(true)
  })

  test('refuses when the request carries no files', async () => {
    const fake = signInContents()
    fake.state.nodeInfo = { 40: { nodeName: 'INPUT', attributes: ['type', 'file'] } }
    const ref = withRef(fake)
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'upload', ref },
      files: [],
    })
    expect(result).toEqual({ ok: false, message: 'No files were sent to upload' })
  })

  test('refuses without a ref', async () => {
    const fake = signInContents()
    const result = await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'upload' },
      files: [fileOf({ name: 'a.txt', text: 'one' })],
    })
    expect(result).toEqual({
      ok: false,
      message: 'Supply the file input ref from the snapshot',
    })
  })

  test('carries a name with a path off the temp directory', async () => {
    const fake = signInContents()
    fake.state.nodeInfo = { 40: { nodeName: 'INPUT', attributes: ['type', 'file'] } }
    const ref = withRef(fake)
    await runBrowserAction({
      webContents: fake.contents,
      input: { action: 'upload', ref },
      files: [fileOf({ name: '../../escape.txt', text: 'one' })],
      animate: false,
    })
    const call = fake.state.cdpCalls.find((entry) => entry.method === 'DOM.setFileInputFiles')
    expect(call.params.files[0].includes('/atlas-upload-')).toBe(true)
    expect(call.params.files[0].endsWith('/.._.._escape.txt')).toBe(true)
  })
})

describe('back, forward and reload', () => {
  const run = (fake, action) =>
    runBrowserAction({ webContents: fake.contents, input: { action }, animate: false })

  test('goes back through the native history', async () => {
    const fake = fakeContents()
    fake.state.canGoBack = true
    fake.state.url = 'https://example.com/previous'
    const result = await run(fake, 'back')
    expect(result.ok).toBe(true)
    expect(fake.state.history).toEqual(['back'])
    expect(result.message.startsWith('Now on Fixture — https://example.com/previous')).toBe(true)
  })

  test('goes forward through the native history', async () => {
    const fake = fakeContents()
    fake.state.canGoForward = true
    const result = await run(fake, 'forward')
    expect(result.ok).toBe(true)
    expect(fake.state.history).toEqual(['forward'])
  })

  test('reloads', async () => {
    const fake = fakeContents()
    const result = await run(fake, 'reload')
    expect(result.ok).toBe(true)
    expect(fake.state.history).toEqual(['reload'])
  })

  test('says when there is no history to move through', async () => {
    const fake = fakeContents()
    expect(await run(fake, 'back')).toEqual({
      ok: false,
      message: 'There is no page to go back to.',
    })
    expect(await run(fake, 'forward')).toEqual({
      ok: false,
      message: 'There is no page to go forward to.',
    })
  })
})
