import { describe, expect, mock, test } from 'bun:test'
import { EventEmitter } from 'node:events'

import { savedNameOf, saveMedia } from '../save-media.js'

const HASH = 'ab'.repeat(32)
const URL_OF_IMAGE = `https://blob.example/media/${HASH}?sig=1`

const itemOf = ({ url, filename, mimeType = 'image/png' }) =>
  Object.assign(new EventEmitter(), {
    getURL: () => url,
    getFilename: () => filename,
    getMimeType: () => mimeType,
    setSaveDialogOptions: mock(),
  })

const contentsOf = (session = new EventEmitter()) =>
  Object.assign(new EventEmitter(), { session, downloadURL: mock() })

describe('savedNameOf', () => {
  test('keeps a real file name', () => {
    expect(savedNameOf({ filename: 'clip.mp4', title: 'Demo', mimeType: 'video/mp4' })).toBe(
      'clip.mp4',
    )
  })

  test('names a content-addressed image after its title', () => {
    expect(savedNameOf({ filename: HASH, title: 'A cube', mimeType: 'image/png' })).toBe(
      'A cube.png',
    )
    expect(savedNameOf({ filename: `${HASH}.png`, title: 'a/b.png', mimeType: 'image/png' })).toBe(
      'b.png',
    )
  })

  test('still has a name without a title', () => {
    expect(savedNameOf({ filename: HASH, title: '', mimeType: 'image/png' })).toBe(`${HASH}.png`)
    expect(savedNameOf({ filename: '', title: undefined, mimeType: '' })).toBe('download')
  })
})

describe('saveMedia', () => {
  test('suggests the name for its own download only, and stops listening', () => {
    const contents = contentsOf()
    saveMedia({ contents, url: URL_OF_IMAGE, title: 'A cube' })
    expect(contents.downloadURL).toHaveBeenCalledWith(URL_OF_IMAGE)

    const other = itemOf({ url: 'https://example.com/report.csv', filename: 'report.csv' })
    contents.session.emit('will-download', {}, other, contents)
    expect(other.setSaveDialogOptions).not.toHaveBeenCalled()

    const own = itemOf({ url: URL_OF_IMAGE, filename: HASH })
    contents.session.emit('will-download', {}, own, contents)
    expect(own.setSaveDialogOptions).toHaveBeenCalledWith({ defaultPath: 'A cube.png' })
    expect(contents.session.listenerCount('will-download')).toBe(0)
  })

  test('gives each of two saves of one image its own download', () => {
    const contents = contentsOf()
    saveMedia({ contents, url: URL_OF_IMAGE, title: 'First' })
    saveMedia({ contents, url: URL_OF_IMAGE, title: 'Second' })
    const names = ['First.png', 'Second.png'].map((defaultPath) => {
      const item = itemOf({ url: URL_OF_IMAGE, filename: HASH })
      contents.session.emit('will-download', {}, item, contents)
      expect(item.setSaveDialogOptions.mock.calls).toEqual([[{ defaultPath }]])
      return defaultPath
    })
    expect(names).toHaveLength(2)
    expect(contents.session.listenerCount('will-download')).toBe(0)
  })

  test('leaves the download of another page alone, and stops when its page closes', () => {
    const contents = contentsOf()
    const other = contentsOf(contents.session)
    saveMedia({ contents, url: URL_OF_IMAGE, title: 'First' })
    const item = itemOf({ url: URL_OF_IMAGE, filename: HASH })
    contents.session.emit('will-download', {}, item, other)
    expect(item.setSaveDialogOptions).not.toHaveBeenCalled()

    contents.emit('destroyed')
    expect(contents.session.listenerCount('will-download')).toBe(0)
  })

  test('reports a broken download, and not one the operator cancels', () => {
    for (const [state, reports] of [
      ['interrupted', 1],
      ['cancelled', 0],
      ['completed', 0],
    ]) {
      const contents = contentsOf()
      const onFailed = mock()
      saveMedia({ contents, url: URL_OF_IMAGE, title: 'A cube', onFailed })
      const item = itemOf({ url: URL_OF_IMAGE, filename: HASH })
      contents.session.emit('will-download', {}, item, contents)
      item.emit('done', {}, state)
      expect(onFailed).toHaveBeenCalledTimes(reports)
    }
  })
})
