import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'

import { downloadsDirectoryOf, numberedName, saveNameOf } from '../save-target'

describe('saveNameOf', () => {
  const nameOf = (name: string, mediaType = 'application/pdf'): string =>
    saveNameOf({ name, mediaType })

  test('keeps an ordinary name', () => {
    expect(nameOf('report.pdf')).toBe('report.pdf')
  })

  test('drops directories from either separator', () => {
    expect(nameOf('../../etc/passwd.pdf')).toBe('passwd.pdf')
    expect(nameOf('C:\\temp\\report.pdf')).toBe('report.pdf')
  })

  test('drops control and direction override characters', () => {
    expect(nameOf('re\u0000po\u001brt\n\u202e.pdf')).toBe('report.pdf')
  })

  test('never yields a hidden file, a dot directory or an empty name', () => {
    expect(nameOf('.zshrc')).toBe('zshrc.pdf')
    expect(nameOf('..')).toBe('attachment.pdf')
    expect(nameOf('folder/')).toBe('attachment.pdf')
  })

  test('adds an extension from the media type only when the name has none', () => {
    expect(nameOf('clip', 'video/mp4')).toBe('clip.mp4')
    expect(nameOf('notes', 'text/plain; charset=utf-8')).toBe('notes.txt')
    expect(nameOf('build.log', 'text/plain')).toBe('build.log')
    expect(nameOf('blob', 'application/x-unknown')).toBe('blob')
  })

  test('clips an overlong name and keeps its extension', () => {
    const clipped = nameOf(`${'é'.repeat(300)}.pdf`)
    expect(Buffer.byteLength(clipped, 'utf8')).toBeLessThanOrEqual(200)
    expect(clipped.endsWith('é.pdf')).toBe(true)
  })
})

describe('numberedName', () => {
  test('numbers before the extension', () => {
    expect(numberedName({ name: 'report.pdf', index: 0 })).toBe('report.pdf')
    expect(numberedName({ name: 'report.pdf', index: 1 })).toBe('report (1).pdf')
    expect(numberedName({ name: 'Makefile', index: 2 })).toBe('Makefile (2)')
  })
})

describe('downloadsDirectoryOf', () => {
  const home = '/home/dennis'
  const chosen = (args: {
    platform: NodeJS.Platform
    xdg?: string
    hasDownloads: boolean
  }): string =>
    downloadsDirectoryOf({
      platform: args.platform,
      home,
      env: args.xdg === undefined ? {} : { XDG_DOWNLOAD_DIR: args.xdg },
      isDirectory: (path) => args.hasDownloads && path === join(home, 'Downloads'),
    })

  test('takes ~/Downloads when it exists, else the home directory', () => {
    expect(chosen({ platform: 'darwin', hasDownloads: true })).toBe('/home/dennis/Downloads')
    expect(chosen({ platform: 'linux', hasDownloads: false })).toBe(home)
  })

  test('honours XDG_DOWNLOAD_DIR on Linux only', () => {
    expect(chosen({ platform: 'linux', xdg: '/data/in', hasDownloads: true })).toBe('/data/in')
    expect(chosen({ platform: 'linux', xdg: '$HOME/in', hasDownloads: true })).toBe(
      '/home/dennis/in',
    )
    expect(chosen({ platform: 'darwin', xdg: '/data/in', hasDownloads: true })).toBe(
      '/home/dennis/Downloads',
    )
  })

  test('ignores a relative or empty XDG_DOWNLOAD_DIR', () => {
    expect(chosen({ platform: 'linux', xdg: 'in', hasDownloads: false })).toBe(home)
    expect(chosen({ platform: 'linux', xdg: '', hasDownloads: false })).toBe(home)
  })
})
